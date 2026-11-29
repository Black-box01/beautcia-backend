import {
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async getAllUsers() {
    return this.usersService.findAll();
  }

  @Get(':id')
  async getUserById(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  @Get(':id/referrals')
  async getUserReferrals(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findReferrals(id);
  }

  @Get(':id/favorites')
  async getUserFavorites(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.getFavorites(id);
  }

  @Post(':id/favorites/:businessId')
  async addToFavorites(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('businessId') businessId: string,
  ) {
    return this.usersService.addToFavorites(id, businessId);
  }

  @Delete(':id/favorites/:businessId')
  async removeFromFavorites(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('businessId') businessId: string,
  ) {
    return this.usersService.removeFromFavorites(id, businessId);
  }

  @Put(':id')
  async updateUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateData: any,
  ) {
    return this.usersService.update(id, updateData);
  }

  @Delete(':id')
  async deleteUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.delete(id);
  }
}
