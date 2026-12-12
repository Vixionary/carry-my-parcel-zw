import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsString } from 'class-validator';
import crypto from 'node:crypto';
import { CurrentUser, JwtAuthGuard, type AuthUserPayload } from '../../common/auth.guard';
import { MarketplaceStoreService } from '../../database/store.service';

class NotificationPrefsDto {
  @IsBoolean()
  pushEnabled: boolean;

  @IsBoolean()
  smsEnabled: boolean;

  @IsBoolean()
  emailEnabled: boolean;

  @IsBoolean()
  marketingOptIn: boolean;
}

class SendMessageDto {
  @IsString()
  body: string;
}

@ApiTags('Notifications & Masked Messaging')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class CommunicationController {
  constructor(private readonly store: MarketplaceStoreService) {}

  @Get('notifications')
  listNotifications(@CurrentUser() auth: AuthUserPayload) {
    return this.store.notifications
      .filter((n) => n.userId === auth.sub)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  @Patch('notifications/:id/read')
  markRead(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const notif = this.store.notifications.find((n) => n.id === id && n.userId === auth.sub);
    if (!notif) throw new NotFoundException('Notification not found.');
    notif.readAt = new Date().toISOString();
    return notif;
  }

  @Put('notifications/preferences')
  updatePreferences(@CurrentUser() auth: AuthUserPayload, @Body() dto: NotificationPrefsDto) {
    const updated = { userId: auth.sub, ...dto };
    this.store.notificationPreferences.set(auth.sub, updated);
    return updated;
  }

  @Get('conversations')
  listConversations(@CurrentUser() auth: AuthUserPayload) {
    return Array.from(this.store.conversations.values())
      .filter((c) => c.participants.includes(auth.sub))
      .map((c) => {
        const booking = this.store.bookings.get(c.bookingId);
        const msgs = this.store.messages.filter((m) => m.conversationId === c.id);
        return {
          ...c,
          bookingRef: booking?.bookingRef,
          lastMessage: msgs[msgs.length - 1] ?? null,
          messageCount: msgs.length,
        };
      });
  }

  @Get('conversations/:id/messages')
  getMessages(@CurrentUser() auth: AuthUserPayload, @Param('id') id: string) {
    const convo = this.store.conversations.get(id);
    if (!convo) throw new NotFoundException('Conversation not found.');
    if (!convo.participants.includes(auth.sub)) throw new ForbiddenException('Not a participant.');
    return this.store.messages.filter((m) => m.conversationId === id);
  }

  @Post('conversations/:id/messages')
  sendMessage(
    @CurrentUser() auth: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    const convo = this.store.conversations.get(id);
    if (!convo) throw new NotFoundException('Conversation not found.');
    if (!convo.participants.includes(auth.sub)) throw new ForbiddenException('Not a participant.');

    const msg = {
      id: crypto.randomUUID(),
      conversationId: id,
      senderId: auth.sub,
      body: dto.body.trim(),
      createdAt: new Date().toISOString(),
    };
    this.store.messages.push(msg);
    return msg;
  }
}
