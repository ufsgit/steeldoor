/**
 * Extract normalized roleId and loginId from req.user populated by JWT middleware.
 */
export function resolveAuthUserContext(req) {
  const user = req?.user || {};
  const rawRole = String(user.role || '').trim().toLowerCase();

  let fallbackRoleId = null;
  if (rawRole === 'admin' || rawRole === 'company' || rawRole === 'superadmin') {
    fallbackRoleId = 1;
  } else if (rawRole === 'coordinator') {
    fallbackRoleId = 2;
  } else if (rawRole === 'branch_head' || rawRole === 'subadmin') {
    fallbackRoleId = 3;
  } else if (rawRole === 'dealer' || rawRole === 'client') {
    fallbackRoleId = 4;
  } else if (rawRole === 'customer' || rawRole === 'user') {
    fallbackRoleId = 5;
  }

  const parsedRoleId = Number(user.roleId ?? user.dbRoleId ?? user.role_id ?? fallbackRoleId);
  const roleId = Number.isInteger(parsedRoleId) && parsedRoleId > 0 ? parsedRoleId : null;

  const parsedLoginId = Number(user.id ?? user.userId ?? user.login_id ?? 0);
  const loginId = Number.isInteger(parsedLoginId) && parsedLoginId > 0 ? parsedLoginId : null;

  return { user, roleId, loginId };
}
