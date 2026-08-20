import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    
    // Debug logging
    console.log('[RolesGuard] Checking roles...');
    console.log('[RolesGuard] Required roles:', requiredRoles);
    console.log('[RolesGuard] User from JWT:', user);
    console.log('[RolesGuard] User role:', user?.role);

    if (!user) {
      console.log('[RolesGuard] No user on request — denying access');
      return false;
    }
    
    // super_admin has access to everything
    if (user?.role?.toLowerCase() === 'super_admin') {
      console.log('[RolesGuard] User is super_admin - granting access');
      return true;
    }
    
    const hasRole = requiredRoles.some(
      (role) => user?.role?.toLowerCase() === role.toLowerCase(),
    );
    
    console.log('[RolesGuard] Has required role:', hasRole);
    
    return hasRole;
  }
}
