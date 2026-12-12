import { Body, Controller, Get, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import type { Request } from 'express';
import { OtpChannel, type AccountIntent } from '@cmp/types';
import { AuthService } from './auth.service';
import { FirebaseRealtimeService } from '../tracking/firebase-realtime.service';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';

class RegisterDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsEmail()
  email: string;

  @IsString()
  phone: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @IsString()
  confirmPassword?: string;

  @IsOptional()
  @IsIn(['SENDER', 'TRAVELLER', 'BOTH'])
  accountIntent?: AccountIntent;

  @IsOptional()
  @IsIn(['USD', 'ZiG'])
  preferredCurrency?: 'USD' | 'ZiG';
}

class LoginDto {
  @IsString()
  identifier: string;

  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  mfaCode?: string;
}

class SendOtpDto {
  @IsEnum(OtpChannel)
  channel: OtpChannel;
}

class VerifyChannelOtpDto {
  @IsEnum(OtpChannel)
  channel: OtpChannel;

  @IsString()
  otp: string;
}

class VerifyOtpDto {
  @IsString()
  otp: string;
}

class UpdateContactDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

class RefreshDto {
  @IsString()
  refreshToken: string;
}

class MfaVerifyDto {
  @IsString()
  code: string;
}

@ApiTags('Authentication & Dual-Channel OTP Verification')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly firebaseRealtime: FirebaseRealtimeService,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.authService.register({
      ...dto,
      clientKey: req.ip || undefined,
    });
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  // ---- Dual-Channel Account OTP Endpoints ----

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('otp/send')
  sendOtp(@CurrentUser() user: AuthUserPayload, @Body() dto: SendOtpDto) {
    return this.authService.sendOtp(user.sub, dto.channel);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('otp/resend')
  resendOtp(@CurrentUser() user: AuthUserPayload, @Body() dto: SendOtpDto) {
    return this.authService.sendOtp(user.sub, dto.channel);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('otp/verify')
  verifyOtp(@CurrentUser() user: AuthUserPayload, @Body() dto: VerifyChannelOtpDto) {
    return this.authService.verifyOtp(user.sub, dto.channel, dto.otp);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('verify-email')
  verifyEmail(@CurrentUser() user: AuthUserPayload, @Body() dto: VerifyOtpDto) {
    return this.authService.verifyEmail(user.sub, dto.otp);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('verify-phone')
  verifyPhone(@CurrentUser() user: AuthUserPayload, @Body() dto: VerifyOtpDto) {
    return this.authService.verifyPhone(user.sub, dto.otp);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('verification-status')
  verificationStatus(@CurrentUser() user: AuthUserPayload) {
    return this.authService.getVerificationStatus(user.sub);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Patch('contact')
  updateContact(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateContactDto) {
    return this.authService.updateContact(user.sub, dto);
  }

  // Backward-compatible legacy phone OTP aliases
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('phone/request-otp')
  requestPhoneOtp(@CurrentUser() user: AuthUserPayload) {
    return this.authService.sendOtp(user.sub, OtpChannel.SMS);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('phone/verify')
  verifyPhoneOtp(@CurrentUser() user: AuthUserPayload, @Body() dto: VerifyOtpDto) {
    return this.authService.verifyPhone(user.sub, dto.otp);
  }

  /**
   * Development/Test-only OTP inspection endpoint.
   * Disabled completely in production (403 Forbidden).
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('dev/test-otp')
  getDevTestOtp(
    @CurrentUser() user: AuthUserPayload,
    @Query('channel') channel: OtpChannel = OtpChannel.EMAIL,
  ) {
    return this.authService.getDevTestOtp(user.sub, channel);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  logout(@CurrentUser() user: AuthUserPayload) {
    return this.authService.logout(user.sub, user.sessionId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('mfa/setup')
  setupMfa(@CurrentUser() user: AuthUserPayload) {
    return this.authService.setupMfa(user.sub);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('mfa/verify')
  verifyMfa(@CurrentUser() user: AuthUserPayload, @Body() dto: MfaVerifyDto) {
    return this.authService.confirmMfa(user.sub, dto.code);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('firebase-token')
  issueFirebaseToken(@CurrentUser() user: AuthUserPayload) {
    return this.firebaseRealtime.createCustomAuthToken(user.sub, user.roles);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthUserPayload) {
    return this.authService.getMe(user.sub);
  }
}
