import { All, Controller, Inject, Module, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Store } from '../../../yanmu/db/store.mjs';
import { Attendance } from '../../../yanmu/features/attendance/service.mjs';
import { routeAttendance } from '../../../yanmu/http/routes/attendance.mjs';
import { RequestGateway } from '../../core/request-gateway.ts';

@Controller('api')
class AttendanceController {
  constructor(private readonly gateway: RequestGateway, @Inject(Attendance) private readonly service: InstanceType<typeof Attendance>) {}

  @All(['owners/:id/attendance', 'owners/:id/attendance/*rest'])
  handle(@Req() req: Request, @Res() res: Response) {
    return this.gateway.run(req, res, ({ path, url, permissions, refreshUser }) => {
      return routeAttendance(req, res, path, url, this.service, permissions, refreshUser);
    });
  }
}

@Module({
  controllers: [AttendanceController],
  providers: [{
    provide: Attendance, inject: [Store],
    useFactory: (store: InstanceType<typeof Store>) =>
      new Attendance(store),
  }],
  exports: [Attendance],
})
export class AttendanceModule {}
