import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  UseGuards,
  Request,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { UserService } from './user.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateBusinessProfileDto } from './dto/update-business-profile.dto';
import { UpdateColumnDto } from './dto/update-column.dto';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('profile')
  async getProfile(@Request() req) {
    return this.userService.findOneById(req.user.userId);
  }

  @Put('profile')
  @UsePipes(new ValidationPipe())
  async updateProfile(@Request() req, @Body() updateProfileDto: UpdateProfileDto) {
    return this.userService.updateProfile(req.user.userId, updateProfileDto);
  }

  @Put('profile/column')
  @UsePipes(new ValidationPipe())
  async updateUserColumn(@Request() req, @Body() updateData: UpdateColumnDto) {
    return this.userService.updateUserColumn(req.user.userId, updateData);
  }

  @Post('business')
  @UsePipes(new ValidationPipe())
  async createBusinessProfile(@Request() req, @Body() updateBusinessProfileDto: UpdateBusinessProfileDto) {
    return this.userService.createBusinessProfile(req.user.userId, updateBusinessProfileDto);
  }

  @Put('business')
  @UsePipes(new ValidationPipe())
  async updateBusinessProfile(@Request() req, @Body() updateBusinessProfileDto: UpdateBusinessProfileDto) {
    return this.userService.updateBusinessProfile(req.user.userId, updateBusinessProfileDto);
  }
}