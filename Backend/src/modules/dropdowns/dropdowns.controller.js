import { dropdownsService } from './dropdowns.service.js';
import { resolveAuthUserContext } from '../../utils/authUser.util.js';

export class DropdownsController {
  /**
   * Helper to resolve role and parentId based on JWT user token
   */
  resolveParams(req, type) {
    const { roleId, loginId } = resolveAuthUserContext(req);
    const cleanType = String(type || '').trim().toLowerCase();
    const isBranchHead = roleId === 3;

    let rawParentId = null;
    if (isBranchHead) {
      // Role 3 (Branch Head): districts are scoped by area_assigned in SP (no parentId),
      // while areas honor optional districtId/parentId query as SP enforces aa.user_id = p_login_id.
      rawParentId = cleanType === 'area'
        ? (req.query.districtId ?? req.query.district_id ?? req.query.parentId ?? req.query.parent_id ?? null)
        : null;
    } else if (cleanType === 'area') {
      rawParentId = req.query.districtId ?? req.query.district_id ?? req.query.parentId ?? req.query.parent_id ?? null;
    } else if (cleanType === 'district') {
      rawParentId = req.query.stateId ?? req.query.state_id ?? req.query.parentId ?? req.query.parent_id ?? null;
    } else {
      rawParentId = req.query.parentId ?? req.query.parent_id ?? req.query.stateId ?? req.query.districtId ?? null;
    }

    const parsedParentId = rawParentId !== null && rawParentId !== '' ? Number(rawParentId) : null;
    const parentId = parsedParentId && !Number.isNaN(parsedParentId) && parsedParentId > 0 ? parsedParentId : null;
    const search = req.query.search ?? req.query.q ?? null;
    const page = req.query.page !== undefined ? Math.max(1, Number(req.query.page) || 1) : null;
    const limit = req.query.limit !== undefined ? Math.max(1, Number(req.query.limit) || 20) : null;

    return {
      roleId,
      loginId,
      parentId,
      search: search ? String(search).trim() : null,
      page,
      limit
    };
  }

  /**
   * GET /api/dropdowns?type=district|area&parentId=1&search=xyz&page=1&limit=20
   */
  async getDropdown(req, res, next) {
    try {
      const type = req.query.type;
      if (!type) {
        return res.status(400).json({
          error: 'Query parameter "type" is required ("district" or "area").'
        });
      }

      const { roleId, loginId, parentId, search, page, limit } = this.resolveParams(req, type);
      const items = await dropdownsService.getDropdownData(type, parentId, search, roleId, loginId, page, limit);

      return res.json({
        type: type.toLowerCase(),
        page,
        limit,
        count: items.length,
        data: items
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/dropdowns/districts?stateId=1&search=xyz&page=1&limit=20
   */
  async getDistricts(req, res, next) {
    try {
      const { roleId, loginId, parentId, search, page, limit } = this.resolveParams(req, 'district');
      const items = await dropdownsService.getDropdownData('district', parentId, search, roleId, loginId, page, limit);

      return res.json({
        type: 'district',
        page,
        limit,
        count: items.length,
        data: items
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/dropdowns/areas?districtId=1&search=xyz&page=1&limit=20
   */
  async getAreas(req, res, next) {
    try {
      const { roleId, loginId, parentId, search, page, limit } = this.resolveParams(req, 'area');
      const items = await dropdownsService.getDropdownData('area', parentId, search, roleId, loginId, page, limit);

      return res.json({
        type: 'area',
        page,
        limit,
        count: items.length,
        data: items
      });
    } catch (err) {
      next(err);
    }
  }
}

export const dropdownsController = new DropdownsController();
