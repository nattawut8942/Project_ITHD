using Dapper;
using HelpDeskApi.Authorization;
using HelpDeskApi.Data;
using HelpDeskApi.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HelpDeskApi.Controllers;

/// <summary>
/// จัดการ matrix สิทธิ์: กำหนดว่าแต่ละบทบาทมีสิทธิ์อะไรบ้าง (แยกตามฟังก์ชัน)
/// ต้องมีสิทธิ์ roles.manage ถึงเข้าถึงได้
/// </summary>
[ApiController]
[Route("api/admin/permissions")]
[Authorize]
public partial class AdminPermissionsController : ControllerBase
{
    private readonly DbConnectionFactory _db;
    private readonly RolePermissionStore _store;

    public AdminPermissionsController(DbConnectionFactory db, RolePermissionStore store)
    {
        _db = db;
        _store = store;
    }

    // GET /api/admin/permissions/matrix
    [HttpGet("matrix")]
    [RequirePermission(AccessRules.PermRolesManage)]
    public async Task<IActionResult> GetMatrix()
    {
        var catalog = await _store.CatalogAsync();
        var grants = await _store.AllGrantsAsync();

        using var conn = await _db.GetOpenConnectionAsync();
        var counts = (await conn.QueryAsync<(string Role, int Cnt)>(
            "SELECT Role AS Role, COUNT(*) AS Cnt FROM dbo.ithd_users WHERE IsActive = 1 GROUP BY Role"))
            .ToDictionary(x => x.Role ?? "", x => x.Cnt, StringComparer.OrdinalIgnoreCase);

        var roles = AccessRules.ValidRoles.Select(r => new
        {
            code = r,
            name = r switch
            {
                AccessRules.RoleAdmin => "ผู้ดูแลระบบ (admin)",
                AccessRules.RoleItStaff => "IT Staff",
                _ => "ผู้ใช้ทั่วไป (user)"
            },
            permissions = grants.TryGetValue(r, out var list) ? list : new List<string>(),
            userCount = counts.TryGetValue(r, out var c) ? c : 0
        });

        return Ok(ApiResponse<object>.Ok(new
        {
            permissions = catalog,
            roles,
            lockedPermissions = AccessRules.AdminLockedPermissions
        }));
    }

    // PUT /api/admin/permissions/matrix/{role}   body: { "permissions": ["master.view", ...] }
    [HttpPut("matrix/{role}")]
    [RequirePermission(AccessRules.PermRolesManage)]
    public async Task<IActionResult> SetRolePermissions(string role, [FromBody] SetRolePermissionsRequest body)
    {
        var target = (role ?? "").Trim().ToLowerInvariant();
        var actor = User.GetEmpCode();

        if (!AccessRules.ValidRoles.Contains(target))
            return BadRequest(ApiResponse.Fail("บทบาทไม่ถูกต้อง (ใช้ admin, it_staff หรือ user)"));

        var requested = (body?.Permissions ?? new List<string>())
            .Select(p => (p ?? "").Trim())
            .Where(p => p.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var catalog = await _store.CatalogAsync();
        var known = catalog.Select(c => c.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var unknown = requested.Where(p => !known.Contains(p)).ToList();
        if (unknown.Count > 0)
            return BadRequest(ApiResponse.Fail($"ไม่รู้จักสิทธิ์: {string.Join(", ", unknown)}"));

        // กันไม่ให้ admin ล็อกตัวเองหรือล็อกทั้งระบบ
        var locked = AccessRules.AdminLockedPermissions;
        if (target == AccessRules.RoleAdmin)
        {
            var missing = locked.Where(l => !requested.Contains(l, StringComparer.OrdinalIgnoreCase)).ToList();
            if (missing.Count > 0)
                return BadRequest(ApiResponse.Fail($"บทบาท admin ต้องมีสิทธิ์ {string.Join(", ", missing)} เสมอ"));
        }

        var actorRole = User.GetRoleValue();
        if (string.Equals(actorRole, target, StringComparison.OrdinalIgnoreCase) &&
            !requested.Contains(AccessRules.PermRolesManage, StringComparer.OrdinalIgnoreCase))
            return BadRequest(ApiResponse.Fail("ไม่สามารถถอนสิทธิ์ roles.manage ของบทบาทตัวเองได้"));

        var before = (await _store.PermissionsForAsync(target)).OrderBy(x => x).ToList();

        using var conn = await _db.GetOpenConnectionAsync();
        using var tx = conn.BeginTransaction();
        await conn.ExecuteAsync(
            "DELETE FROM dbo.ithd_role_permissions WHERE role_code = @target",
            new { target }, tx);
        foreach (var perm in requested)
        {
            await conn.ExecuteAsync(
                @"INSERT INTO dbo.ithd_role_permissions (role_code, perm_code, granted_by, granted_at)
                  VALUES (@target, @perm, @actor, SYSDATETIME())",
                new { target, perm, actor }, tx);
        }
        tx.Commit();

        _store.Invalidate();

        var added = requested.Except(before, StringComparer.OrdinalIgnoreCase).OrderBy(x => x).ToList();
        var removed = before.Except(requested, StringComparer.OrdinalIgnoreCase).OrderBy(x => x).ToList();
        var details = $"เพิ่ม: {(added.Count > 0 ? string.Join(", ", added) : "-")}; " +
                      $"ถอน: {(removed.Count > 0 ? string.Join(", ", removed) : "-")}";
        await AdminActionLog.WriteAsync(_db, User, "Role Permissions Changed", target, details);

        return Ok(ApiResponse<object>.Ok(new { role = target, permissions = requested }, "บันทึกสิทธิ์ของบทบาทแล้ว"));
    }
}

public class SetRolePermissionsRequest
{
    public List<string>? Permissions { get; set; }
}

public class SetUserOverridesRequest
{
    public List<UserOverrideItem>? Overrides { get; set; }
}

public class UserOverrideItem
{
    public string? Perm { get; set; }
    public string? Mode { get; set; }
}

public partial class AdminPermissionsController
{
    // GET /api/admin/permissions/users/{empCode}
    [HttpGet("users/{empCode}")]
    [RequirePermission(AccessRules.PermRolesManage)]
    public async Task<IActionResult> GetUserOverrides(string empCode)
    {
        var target = (empCode ?? "").Trim();
        using var conn = await _db.GetOpenConnectionAsync();
        var user = await conn.QueryFirstOrDefaultAsync<UserBasicRow>(
            "SELECT Name AS Name, Role AS Role FROM dbo.ithd_users WHERE empCode = @target", new { target });
        if (user == null)
            return NotFound(ApiResponse.Fail("ไม่พบผู้ใช้นี้"));

        var role = user.Role ?? AccessRules.RoleUser;
        var rolePerms = await _store.PermissionsForAsync(role);
        var overrides = await _store.UserOverridesAsync(target);
        var effective = AccessRules.ApplyOverrides(rolePerms, overrides.Select(o => (o.Perm, o.Mode)))
            .OrderBy(x => x).ToList();
        var catalog = await _store.CatalogAsync();

        return Ok(ApiResponse<object>.Ok(new
        {
            empCode = target,
            name = user.Name,
            role,
            rolePermissions = rolePerms,
            overrides = overrides.Select(o => new { perm = o.Perm, mode = o.Mode }),
            effective,
            permissions = catalog,
            lockedPermissions = AccessRules.AdminLockedPermissions
        }));
    }

    // PUT /api/admin/permissions/users/{empCode}   body: { "overrides": [{ "perm": "...", "mode": "grant" | "revoke" }] }
    [HttpPut("users/{empCode}")]
    [RequirePermission(AccessRules.PermRolesManage)]
    public async Task<IActionResult> SetUserOverrides(string empCode, [FromBody] SetUserOverridesRequest body)
    {
        var target = (empCode ?? "").Trim();
        var actor = User.GetEmpCode();

        var items = (body?.Overrides ?? new List<UserOverrideItem>()).ToList();
        var normalized = new List<(string Perm, string Mode)>();
        foreach (var item in items)
        {
            var perm = (item.Perm ?? "").Trim();
            var mode = (item.Mode ?? "").Trim().ToLowerInvariant();
            if (mode != "grant" && mode != "revoke")
                return BadRequest(ApiResponse.Fail($"โหมดไม่ถูกต้องสำหรับสิทธิ์ {perm} (ใช้ grant หรือ revoke)"));
            normalized.Add((perm, mode));
        }

        var duplicates = normalized.GroupBy(x => x.Perm, StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
            return BadRequest(ApiResponse.Fail($"สิทธิ์ซ้ำ: {string.Join(", ", duplicates)}"));

        var catalog = await _store.CatalogAsync();
        var known = catalog.Select(c => c.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var unknown = normalized.Where(x => !known.Contains(x.Perm)).Select(x => x.Perm).ToList();
        if (unknown.Count > 0)
            return BadRequest(ApiResponse.Fail($"ไม่รู้จักสิทธิ์: {string.Join(", ", unknown)}"));

        using var conn = await _db.GetOpenConnectionAsync();
        var user = await conn.QueryFirstOrDefaultAsync<UserBasicRow>(
            "SELECT Name AS Name, Role AS Role FROM dbo.ithd_users WHERE empCode = @target", new { target });
        if (user == null)
            return NotFound(ApiResponse.Fail("ไม่พบผู้ใช้นี้"));

        var role = user.Role ?? AccessRules.RoleUser;
        var rolePerms = await _store.PermissionsForAsync(role);
        var effective = AccessRules.ApplyOverrides(rolePerms, normalized);

        // กันล็อกตัวเอง และกันไม่ให้ admin ไม่มีสิทธิ์ที่ระบบล็อกไว้
        if (string.Equals(role, AccessRules.RoleAdmin, StringComparison.OrdinalIgnoreCase))
        {
            var missing = AccessRules.AdminLockedPermissions.Where(l => !effective.Contains(l)).ToList();
            if (missing.Count > 0)
                return BadRequest(ApiResponse.Fail($"admin ต้องมีสิทธิ์ {string.Join(", ", missing)} เสมอ"));
        }
        if (string.Equals(target, actor, StringComparison.OrdinalIgnoreCase) && !effective.Contains(AccessRules.PermRolesManage))
            return BadRequest(ApiResponse.Fail("ไม่สามารถถอนสิทธิ์ roles.manage ของตัวเองได้"));

        var before = (await _store.UserOverridesAsync(target)).Select(o => $"{o.Mode}:{o.Perm}").OrderBy(x => x).ToList();

        using var tx = conn.BeginTransaction();
        await conn.ExecuteAsync("DELETE FROM dbo.ithd_user_permissions WHERE empCode = @target", new { target }, tx);
        foreach (var (perm, mode) in normalized)
        {
            await conn.ExecuteAsync(
                @"INSERT INTO dbo.ithd_user_permissions (empCode, perm_code, mode, granted_by, granted_at)
                  VALUES (@target, @perm, @mode, @actor, SYSDATETIME())",
                new { target, perm, mode, actor }, tx);
        }
        tx.Commit();

        var after = normalized.Select(x => $"{x.Mode}:{x.Perm}").OrderBy(x => x).ToList();
        var details = $"ก่อน: {(before.Count > 0 ? string.Join(", ", before) : "-")}; " +
                      $"หลัง: {(after.Count > 0 ? string.Join(", ", after) : "-")}";
        await AdminActionLog.WriteAsync(_db, User, "User Permission Overrides Changed", target, details);

        return Ok(ApiResponse<object>.Ok(new
        {
            empCode = target,
            effective = effective.OrderBy(x => x).ToList()
        }, "บันทึกสิทธิ์รายบุคคลแล้ว (มีผลเมื่อผู้ใช้เข้าสู่ระบบใหม่)"));
    }
}

public class UserBasicRow
{
    public string? Name { get; set; }
    public string? Role { get; set; }
}
