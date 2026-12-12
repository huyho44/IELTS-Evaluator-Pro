import { Controller, Get, Header, Headers, Query } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { AnalyticsService, type AuditQuery } from './analytics.service.js';

@Controller('admin')
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly auth: AuthService,
  ) {}
  // GET /admin/analytics?courseId=&scope=assigned (admins and assigned instructors)
  // scope=assigned limits an admin who also teaches to their assigned courses.
  @Header('Cache-Control', 'private, no-store')
  @Get('analytics')
  async report(
    @Query('courseId') courseId?: string,
    @Query('scope') scope?: string,
    @Headers('authorization') h?: string,
  ) {
    return this.analytics.analytics(await this.auth.authenticate(h), {
      courseId,
      scope,
    });
  }
  // GET /admin/audit-events?actorId=&action=&entityType=&entityKey=&from=&to=&cursor=&limit=
  @Header('Cache-Control', 'private, no-store')
  @Get('audit-events')
  async audit(
    @Query() query: AuditQuery,
    @Headers('authorization') h?: string,
  ) {
    return this.analytics.auditEvents(await this.auth.authenticate(h), query);
  }
}
