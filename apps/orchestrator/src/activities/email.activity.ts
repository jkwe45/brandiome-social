import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { EmailService } from '@gitroom/nestjs-libraries/services/email.service';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { memberScope } from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import { UsersService } from '@gitroom/nestjs-libraries/database/prisma/users/users.service';

@Injectable()
@Activity()
export class EmailActivity {
  constructor(
    private _emailService: EmailService,
    private _organizationService: OrganizationService,
    private _usersService: UsersService
  ) {}

  @ActivityMethod()
  async sendEmail(to: string, subject: string, html: string, replyTo?: string) {
    return this._emailService.sendEmailSync(to, subject, html, replyTo);
  }

  @ActivityMethod()
  async sendEmailAsync(to: string, subject: string, html: string, sendTo: 'top' | 'bottom', replyTo?: string) {
    return await this._emailService.sendEmail(to, subject, html, sendTo, replyTo);
  }

  @ActivityMethod()
  async getUserOrgs(id: string) {
    // a limited member gets no organization-wide mail: it names every client
    const team = await this._organizationService.getTeam(id);
    return (
      team && {
        ...team,
        users: team.users.filter(
          ({ role, limited, user }) => !memberScope({ role, limited }, user.id)
        ),
      }
    );
  }

  @ActivityMethod()
  async claimReviewAskEmail(userId: string) {
    return this._usersService.claimReviewAskEmail(userId);
  }

  @ActivityMethod()
  async setStreak(organizationId: string, type: 'start' | 'end') {
    return this._organizationService.setStreak(organizationId, type);
  }

  @ActivityMethod()
  async getLastPublishDate(organizationId: string) {
    return this._organizationService.getLastPublishDate(organizationId);
  }
}
