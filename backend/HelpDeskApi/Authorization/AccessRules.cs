namespace HelpDeskApi.Authorization;

/// <summary>
/// กฎการเข้าถึงทั้งหมดของระบบอยู่ที่นี่ที่เดียว (บทบาท สิทธิ์ และการยกเลิกคำขอ)
/// ใช้ทั้งใน AuthController และ TicketController และถูกทดสอบโดยโปรเจกต์ Tests
/// </summary>
public static class AccessRules
{
    public const string RoleAdmin = "admin";
    public const string RoleItStaff = "it_staff";
    public const string RoleUser = "user";

    // สิทธิ์แยกตามฟังก์ชัน (ต้องตรงกับ dbo.ithd_permissions)
    public const string PermMasterView = "master.view";
    public const string PermMasterCreate = "master.create";
    public const string PermMasterEdit = "master.edit";
    public const string PermMasterDelete = "master.delete";
    public const string PermUsersView = "users.view";
    public const string PermUsersRole = "users.role";
    public const string PermRolesManage = "roles.manage";
    public const string PermLogsView = "logs.view";
    public const string PermTicketsManage = "tickets.manage";
    public const string PermTicketsCorrect = "tickets.correct";

    /// <summary>สิทธิ์ที่ admin ต้องมีเสมอ เพื่อไม่ให้ระบบล็อกตัวเองออกจากการจัดการ</summary>
    public static readonly string[] AdminLockedPermissions = { PermRolesManage, PermUsersRole };

    public const string ItStaffCostCenter = "7510";

    public static readonly string[] ValidRoles = { RoleAdmin, RoleItStaff, RoleUser };

    /// <summary>
    /// บทบาทที่ตั้งจากหน้าเว็บ (manual) จะคงไว้ ส่วนที่ยังไม่ได้ตั้งเอง (auto) จะคำนวณจาก cost center ทุกครั้งที่ login
    /// </summary>
    public static string ResolveRole(string? savedRole, string? roleSource, string? costCenter)
    {
        if (string.Equals(roleSource, "manual", StringComparison.OrdinalIgnoreCase)
            && savedRole is RoleAdmin or RoleItStaff or RoleUser)
            return savedRole!;
        return DefaultRoleFor(costCenter);
    }

    /// <summary>บทบาทเริ่มต้นจาก cost center: 7510 เป็น it_staff ที่เหลือเป็น user</summary>
    public static string DefaultRoleFor(string? costCenter) =>
        (costCenter ?? "").Trim() == ItStaffCostCenter ? RoleItStaff : RoleUser;

    /// <summary>
    /// สิทธิ์เริ่มต้นของแต่ละบทบาทในโค้ด ใช้เป็น fallback เมื่ออ่านตารางสิทธิ์ไม่ได้
    /// ค่าที่ใช้จริงมาจาก dbo.ithd_role_permissions ผ่าน RolePermissionStore
    /// </summary>
    public static List<string> DefaultPermissionsFor(string? role) => role switch
    {
        RoleAdmin => new List<string>
        {
            PermMasterView, PermMasterCreate, PermMasterEdit, PermMasterDelete,
            PermUsersView, PermUsersRole, PermRolesManage,
            PermLogsView, PermTicketsManage, PermTicketsCorrect
        },
        RoleItStaff => new List<string> { PermTicketsManage },
        _ => new List<string>()
    };

    /// <summary>
    /// สิทธิ์ที่ใช้จริงของผู้ใช้ = สิทธิ์ของบทบาท + สิทธิ์รายบุคคล
    /// mode "grant" เพิ่มสิทธิ์ให้ ส่วน "revoke" ถอนสิทธิ์ที่บทบาทให้มา (รหัสอื่นถูกข้าม)
    /// </summary>
    public static HashSet<string> ApplyOverrides(IEnumerable<string> rolePerms, IEnumerable<(string Perm, string Mode)> overrides)
    {
        var set = new HashSet<string>(rolePerms, StringComparer.OrdinalIgnoreCase);
        foreach (var (perm, mode) in overrides)
        {
            if (string.Equals(mode, "grant", StringComparison.OrdinalIgnoreCase)) set.Add(perm);
            else if (string.Equals(mode, "revoke", StringComparison.OrdinalIgnoreCase)) set.Remove(perm);
        }
        return set;
    }

    /// <summary>IT staff = admin หรือ it_staff</summary>
    public static bool IsItStaffRole(string? role) => role is RoleAdmin or RoleItStaff;

    /// <summary>
    /// ผู้แจ้งยกเลิกคำขอของตัวเองได้เฉพาะตอนที่เคสยังเป็น Open
    /// </summary>
    public static bool CanCancelOwn(string actorEmpCode, string ticketEmpCreated, string? ticketStatus) =>
        string.Equals((actorEmpCode ?? "").Trim(), (ticketEmpCreated ?? "").Trim(), StringComparison.OrdinalIgnoreCase)
        && ticketStatus == "Open";
}
