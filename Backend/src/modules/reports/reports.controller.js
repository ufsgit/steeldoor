import { reportsService } from './reports.service.js';
import { resolveAuthUserContext } from '../../utils/authUser.util.js';

function normalizeDateQueryParam(value, fieldName) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (!match) {
    const err = new Error(`Invalid "${fieldName}" format. Expected YYYY-MM-DD.`);
    err.status = 400;
    throw err;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    const err = new Error(`Invalid "${fieldName}" calendar date.`);
    err.status = 400;
    throw err;
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
}

export class ReportsController {
  async getBookingReports(req, res, next) {
    try {
      const { roleId, loginId } = resolveAuthUserContext(req);
      if (!roleId) {
        return res.status(200).json({
          success: true,
          data: []
        });
      }

      // Role 3 (Branch Head) is scoped in SP by area_assigned/branch_head_id via loginId;
      // Role 1 & 2 (Company/Coordinator) can optionally filter by districtId.
      const assignedHeadDistrictId =
        roleId === 3
          ? null
          : req.query.assignedHeadDistrictId ??
            req.query.assigned_head_district_id ??
            req.query.districtId ??
            req.query.district_id ??
            null;

      const dateFrom = normalizeDateQueryParam(
        req.query.dateFrom ?? req.query.date_from ?? req.query.fromDate ?? req.query.from_date,
        'dateFrom'
      );
      const dateTo = normalizeDateQueryParam(
        req.query.dateTo ?? req.query.date_to ?? req.query.toDate ?? req.query.to_date,
        'dateTo'
      );

      const data = await reportsService.getBookingReports({
        roleId,
        loginId,
        assignedHeadDistrictId,
        dateFrom,
        dateTo
      });

      return res.status(200).json({
        success: true,
        data
      });
    } catch (err) {
      next(err);
    }
  }
}

export const reportsController = new ReportsController();
