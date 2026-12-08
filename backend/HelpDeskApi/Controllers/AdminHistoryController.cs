using System.Security.Claims;
using Dapper;
using HelpDeskApi.Authorization;
using HelpDeskApi.Data;
using HelpDeskApi.Models;
using Microsoft.AspNetCore.Mvc;

namespace HelpDeskApi.Controllers;

/// <summary>
/// History endpoints for the admin "ประวัติ" page: ticket history across all tickets and admin actions.
/// Login history stays in AdminController.GetLoginLogs.
/// </summary>
public partial class AdminController
{
    /// <summary>
    /// Current role of the employee in the given column (from dbo.ithd_users).
    /// This is the role now, not the role at the time of the action. Null when the employee is not in ithd_users.
    /// </summary>
    private static string RoleSubquery(string empCodeColumn) =>
        $"(SELECT TOP 1 u.Role FROM dbo.ithd_users u WHERE LTRIM(RTRIM(u.empCode)) = LTRIM(RTRIM({empCodeColumn})))";

    // GET /api/admin/ticket-history?actionType=&actor=&reqId=&role=&from=&to=&page=1&pageSize=50
    [HttpGet("ticket-history")]
    [RequirePermission("logs.view")]
    public async Task<IActionResult> GetTicketHistory(
        [FromQuery] string? actionType,
        [FromQuery] string? actor,
        [FromQuery] string? reqId,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        [FromQuery] string? role = null)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var where = new List<string> { "1 = 1" };
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(actionType))
        {
            where.Add("h.action_type = @actionType");
            p.Add("actionType", actionType.Trim());
        }
        if (!string.IsNullOrWhiteSpace(role) && AllowedRoles.Contains(role.Trim()))
        {
            where.Add($"{RoleSubquery("h.actor_empCode")} = @role");
            p.Add("role", role.Trim());
        }
        if (!string.IsNullOrWhiteSpace(actor))
        {
            where.Add("(h.actor_empCode LIKE @actor OR h.actor_name LIKE @actor)");
            p.Add("actor", $"%{actor.Trim()}%");
        }
        if (!string.IsNullOrWhiteSpace(reqId))
        {
            where.Add("t.req_id LIKE @reqId");
            p.Add("reqId", $"%{reqId.Trim()}%");
        }
        if (from.HasValue)
        {
            where.Add("h.created_at >= @from");
            p.Add("from", from.Value.Date);
        }
        if (to.HasValue)
        {
            where.Add("h.created_at < @to");
            p.Add("to", to.Value.Date.AddDays(1));
        }

        var whereSql = string.Join(" AND ", where);
        p.Add("offset", (page - 1) * pageSize);
        p.Add("pageSize", pageSize);

        using var conn = await _db.GetOpenConnectionAsync();

        var total = await conn.ExecuteScalarAsync<int>($@"
            SELECT COUNT(*)
            FROM dbo.ithd_ticket_history h
            LEFT JOIN dbo.ithd_tickets t ON t.id = h.ticket_id
            WHERE {whereSql}", p);

        var rows = await conn.QueryAsync<TicketHistoryRow>($@"
            SELECT h.id AS Id, h.ticket_id AS TicketId, t.req_id AS ReqId, t.project_name AS ProjectName,
                   h.action_type AS ActionType, h.actor_empCode AS ActorEmpCode, h.actor_name AS ActorName,
                   h.details AS Details, h.created_at AS CreatedAt,
                   {RoleSubquery("h.actor_empCode")} AS ActorRole
            FROM dbo.ithd_ticket_history h
            LEFT JOIN dbo.ithd_tickets t ON t.id = h.ticket_id
            WHERE {whereSql}
            ORDER BY h.created_at DESC, h.id DESC
            OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY", p);

        return Ok(ApiResponse<object>.Ok(new { total, page, pageSize, items = rows }));
    }

    // GET /api/admin/admin-logs?actionType=&actor=&from=&to=&page=1&pageSize=50
    // Needs dbo.ithd_admin_logs (sql/create_ithd_admin_logs.sql). Until that script is run this returns an error.
    [HttpGet("admin-logs")]
    [RequirePermission("logs.view")]
    public async Task<IActionResult> GetAdminLogs(
        [FromQuery] string? actionType,
        [FromQuery] string? actor,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var where = new List<string> { "1 = 1" };
        var p = new DynamicParameters();

        if (!string.IsNullOrWhiteSpace(actionType))
        {
            where.Add("action_type = @actionType");
            p.Add("actionType", actionType.Trim());
        }
        if (!string.IsNullOrWhiteSpace(actor))
        {
            where.Add("(actor_empCode LIKE @actor OR actor_name LIKE @actor)");
            p.Add("actor", $"%{actor.Trim()}%");
        }
        if (from.HasValue)
        {
            where.Add("created_at >= @from");
            p.Add("from", from.Value.Date);
        }
        if (to.HasValue)
        {
            where.Add("created_at < @to");
            p.Add("to", to.Value.Date.AddDays(1));
        }

        var whereSql = string.Join(" AND ", where);
        p.Add("offset", (page - 1) * pageSize);
        p.Add("pageSize", pageSize);

        try
        {
            using var conn = await _db.GetOpenConnectionAsync();

            var total = await conn.ExecuteScalarAsync<int>(
                $"SELECT COUNT(*) FROM dbo.ithd_admin_logs WHERE {whereSql}", p);

            var rows = await conn.QueryAsync<AdminLogRow>($@"
                SELECT id AS Id, actor_empCode AS ActorEmpCode, actor_name AS ActorName,
                       action_type AS ActionType, target AS Target, details AS Details, created_at AS CreatedAt
                FROM dbo.ithd_admin_logs
                WHERE {whereSql}
                ORDER BY created_at DESC, id DESC
                OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY", p);

            return Ok(ApiResponse<object>.Ok(new { total, page, pageSize, items = rows }));
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Admin logs query error: {ex.Message}");
            return StatusCode(500, ApiResponse.Fail("ยังไม่ได้สร้างตาราง ithd_admin_logs หรืออ่านข้อมูลไม่ได้"));
        }
    }
}

/// <summary>Writes one row to dbo.ithd_admin_logs. Never throws: a failed log must not undo the admin's change.</summary>
public static class AdminActionLog
{
    public static async Task WriteAsync(DbConnectionFactory db, ClaimsPrincipal user, string actionType, string target, string details)
    {
        try
        {
            using var conn = await db.GetOpenConnectionAsync();
            await conn.ExecuteAsync(@"
                INSERT INTO dbo.ithd_admin_logs (actor_empCode, actor_name, action_type, target, details)
                VALUES (@actorEmpCode, @actorName, @actionType, @target, @details)",
                new
                {
                    actorEmpCode = user.GetEmpCode(),
                    actorName = user.GetName(),
                    actionType,
                    target = target.Length > 100 ? target[..100] : target,
                    details = details.Length > 1000 ? details[..1000] : details
                });
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Admin log write failed ({actionType}): {ex.Message}");
        }
    }
}

public class TicketHistoryRow
{
    public long Id { get; set; }
    public int TicketId { get; set; }
    public string? ReqId { get; set; }
    public string? ProjectName { get; set; }
    public string? ActionType { get; set; }
    public string? ActorEmpCode { get; set; }
    public string? ActorName { get; set; }
    public string? Details { get; set; }
    public DateTime CreatedAt { get; set; }
    public string? ActorRole { get; set; }
}

public class AdminLogRow
{
    public long Id { get; set; }
    public string? ActorEmpCode { get; set; }
    public string? ActorName { get; set; }
    public string? ActionType { get; set; }
    public string? Target { get; set; }
    public string? Details { get; set; }
    public DateTime CreatedAt { get; set; }
}
