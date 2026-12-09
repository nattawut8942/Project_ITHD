using Dapper;
using HelpDeskApi.Data;

namespace HelpDeskApi.Authorization;

/// <summary>สิทธิ์รายบุคคลหนึ่งรายการ (dbo.ithd_user_permissions)</summary>
public class UserOverrideRow
{
    public string Perm { get; set; } = "";
    public string Mode { get; set; } = "";
}

/// <summary>รายการสิทธิ์หนึ่งรายการใน catalog (dbo.ithd_permissions)</summary>
public class PermissionCatalogItem
{
    public string Code { get; set; } = "";
    public string Module { get; set; } = "";
    public string ActionName { get; set; } = "";
    public string NameTh { get; set; } = "";
    public int SortOrder { get; set; }
}

/// <summary>
/// อ่านสิทธิ์ของแต่ละบทบาทจาก dbo.ithd_role_permissions และเก็บไว้ในแคช
/// ถ้าอ่านตารางไม่ได้ (ยังไม่รันสคริปต์ หรือฐานข้อมูลมีปัญหา) จะใช้ค่าเริ่มต้นในโค้ดแทน เพื่อไม่ให้ระบบล็อกทุกคนออก
/// </summary>
public class RolePermissionStore
{
    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(5);

    private readonly DbConnectionFactory _db;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private Dictionary<string, List<string>>? _grants;
    private DateTime _loadedAt = DateTime.MinValue;

    public RolePermissionStore(DbConnectionFactory db) => _db = db;

    /// <summary>สิทธิ์ของบทบาทที่ใช้จริง (อ่านจากแคชหรือฐานข้อมูล)</summary>
    public async Task<List<string>> PermissionsForAsync(string? role)
    {
        if (string.IsNullOrEmpty(role) || !AccessRules.ValidRoles.Contains(role))
            return new List<string>();

        var all = await AllGrantsAsync();
        return all.TryGetValue(role, out var list) ? new List<string>(list) : new List<string>();
    }

    /// <summary>สิทธิ์ที่ใช้จริงของผู้ใช้ = บทบาท + สิทธิ์รายบุคคล (ถ้าอ่านไม่ได้ จะใช้สิทธิ์ของบทบาท)</summary>
    public async Task<List<string>> EffectivePermissionsAsync(string empCode, string? role)
    {
        var rolePerms = await PermissionsForAsync(role);
        try
        {
            var overrides = await UserOverridesAsync(empCode);
            return AccessRules.ApplyOverrides(rolePerms, overrides.Select(o => (o.Perm, o.Mode)))
                .OrderBy(x => x).ToList();
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"⚠️ User overrides fallback to role permissions: {e.Message}");
            return rolePerms;
        }
    }

    /// <summary>สิทธิ์รายบุคคลที่ตั้งไว้ของผู้ใช้หนึ่งคน (อ่านตรงจากฐานข้อมูล ไม่ใช้แคช)</summary>
    public async Task<List<UserOverrideRow>> UserOverridesAsync(string empCode)
    {
        using var conn = await _db.GetOpenConnectionAsync();
        var rows = await conn.QueryAsync<UserOverrideRow>(
            "SELECT perm_code AS Perm, mode AS Mode FROM dbo.ithd_user_permissions WHERE empCode = @empCode",
            new { empCode });
        return rows.ToList();
    }

    /// <summary>สิทธิ์ของทุกบทบาท (ใช้กับหน้า matrix)</summary>
    public async Task<Dictionary<string, List<string>>> AllGrantsAsync()
    {
        if (_grants != null && DateTime.UtcNow - _loadedAt < CacheTtl)
            return _grants;

        await _gate.WaitAsync();
        try
        {
            if (_grants != null && DateTime.UtcNow - _loadedAt < CacheTtl)
                return _grants;

            var (map, ok) = await LoadAsync();
            _grants = map;
            // ใช้ค่าเริ่มต้นในโค้ดแบบไม่เก็บแคช เพื่อให้ลองอ่านฐานข้อมูลใหม่ในครั้งถัดไป
            _loadedAt = ok ? DateTime.UtcNow : DateTime.MinValue;
            return _grants;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>ล้างแคชหลังมีการแก้ไขสิทธิ์ เพื่อให้มีผลทันทีกับการ login รอบถัดไป</summary>
    public void Invalidate()
    {
        _grants = null;
        _loadedAt = DateTime.MinValue;
    }

    /// <summary>catalog ของสิทธิ์ทั้งหมด เรียงตามที่กำหนด</summary>
    public async Task<List<PermissionCatalogItem>> CatalogAsync()
    {
        using var conn = await _db.GetOpenConnectionAsync();
        var rows = await conn.QueryAsync<PermissionCatalogItem>(
            @"SELECT code AS Code, module AS Module, action_name AS ActionName, name_th AS NameTh, sort_order AS SortOrder
              FROM dbo.ithd_permissions ORDER BY sort_order, code");
        return rows.ToList();
    }

    /// <returns>แผนที่สิทธิ์ และ ok = true ถ้าอ่านฐานข้อมูลสำเร็จ</returns>
    private async Task<(Dictionary<string, List<string>> Map, bool Ok)> LoadAsync()
    {
        try
        {
            using var conn = await _db.GetOpenConnectionAsync();
            var rows = await conn.QueryAsync<(string RoleCode, string PermCode)>(
                "SELECT role_code AS RoleCode, perm_code AS PermCode FROM dbo.ithd_role_permissions");

            var map = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            foreach (var (role, perm) in rows)
            {
                if (!map.TryGetValue(role, out var list))
                    map[role] = list = new List<string>();
                list.Add(perm);
            }
            return (map, true);
        }
        catch (Exception e)
        {
            // ตารางยังไม่ถูกสร้าง หรือฐานข้อมูลมีปัญหา: ใช้ค่าเริ่มต้นในโค้ด
            Console.Error.WriteLine($"⚠️ RolePermissionStore fallback to code defaults: {e.Message}");
            var fallback = AccessRules.ValidRoles.ToDictionary(
                r => r, r => AccessRules.DefaultPermissionsFor(r), StringComparer.OrdinalIgnoreCase);
            return (fallback, false);
        }
    }
}
