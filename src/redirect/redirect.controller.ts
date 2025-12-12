import { Controller, Get, Query, Res } from '@nestjs/common';
import { Response } from 'express';

@Controller('redirect')
export class RedirectController {
  @Get()
  redirectToApp(
    @Query('businessId') businessId: string,
    @Res() res: Response
  ) {
    // Send the redirect HTML page
    res.sendFile('redirect.html', { root: 'src/public' });
  }
}