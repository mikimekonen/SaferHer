import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { Locale } from '../../generated/prisma/client';
import { AppEnv } from '../config/env.schema';

export interface OutboundEmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  template:
    | 'EMAIL_VERIFICATION'
    | 'PASSWORD_RESET'
    | 'TRUSTED_CONTACT_INVITE'
    | 'SOS_ALERT'
    | 'JOURNEY_ALERT';
  locale: Locale;
  // Kept only in memory for automated test verification; never logged or exposed over HTTP.
  actionUrl?: string;
}

export interface SentEmailRecord {
  messageId: string;
  template: OutboundEmailMessage['template'] | 'TRUSTED_CONTACT_SMS_SANDBOX';
  locale: Locale;
  sentAt: string;
  to: string;
  actionUrl?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly sandboxOutbox: SentEmailRecord[] = [];
  private transporter: Transporter | null = null;

  constructor(private readonly configService: ConfigService<AppEnv, true>) {
    const mode = this.configService.get('NOTIFICATION_MODE', { infer: true });
    if (mode === 'smtp' || mode === 'live') {
      this.transporter = createTransport({
        host: this.configService.get('SMTP_HOST', { infer: true }),
        port: this.configService.get('SMTP_PORT', { infer: true }),
        secure: false,
      });
    }
  }

  async sendVerificationEmail(params: {
    to: string;
    token: string;
    locale: Locale;
  }): Promise<{ messageId: string }> {
    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const actionUrl = `${appBaseUrl}/${params.locale}/verify-email?token=${encodeURIComponent(params.token)}`;

    const copy = this.getVerificationCopy(params.locale, actionUrl);
    return this.dispatch({
      to: params.to,
      subject: copy.subject,
      text: copy.text,
      html: copy.html,
      template: 'EMAIL_VERIFICATION',
      locale: params.locale,
      actionUrl,
    });
  }

  async sendPasswordResetEmail(params: {
    to: string;
    token: string;
    locale: Locale;
  }): Promise<{ messageId: string }> {
    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const actionUrl = `${appBaseUrl}/${params.locale}/reset-password?token=${encodeURIComponent(params.token)}`;

    const copy = this.getPasswordResetCopy(params.locale, actionUrl);
    return this.dispatch({
      to: params.to,
      subject: copy.subject,
      text: copy.text,
      html: copy.html,
      template: 'PASSWORD_RESET',
      locale: params.locale,
      actionUrl,
    });
  }

  async sendTrustedContactInviteEmail(params: {
    to: string;
    token: string;
    locale: Locale;
  }): Promise<{ messageId: string }> {
    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const actionUrl = `${appBaseUrl}/${params.locale}/verify-contact?token=${encodeURIComponent(params.token)}`;

    const copy = this.getTrustedContactInviteCopy(params.locale, actionUrl);
    return this.dispatch({
      to: params.to,
      subject: copy.subject,
      text: copy.text,
      html: copy.html,
      template: 'TRUSTED_CONTACT_INVITE',
      locale: params.locale,
      actionUrl,
    });
  }

  /**
   * Records a sandbox SMS invitation challenge for test verification without claiming real telecom SMS delivery.
   */
  recordSandboxSmsChallenge(params: {
    toPhone: string;
    token: string;
    locale: Locale;
  }): { messageId: string } {
    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const actionUrl = `${appBaseUrl}/${params.locale}/verify-contact?token=${encodeURIComponent(params.token)}`;
    const messageId = `sandbox_sms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    this.sandboxOutbox.push({
      messageId,
      template: 'TRUSTED_CONTACT_SMS_SANDBOX',
      locale: params.locale,
      sentAt: new Date().toISOString(),
      to: params.toPhone,
      actionUrl,
    });
    if (this.sandboxOutbox.length > 100) {
      this.sandboxOutbox.shift();
    }

    this.logger.log(`Trusted contact SMS challenge queued in sandbox mode messageId=${messageId}`);
    return { messageId };
  }

  async sendOperationalEmail(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
    template: 'SOS_ALERT' | 'JOURNEY_ALERT';
    locale: Locale;
  }): Promise<{ messageId: string }> {
    return this.dispatch(params);
  }

  /**
   * Used solely by automated unit/integration tests to verify email dispatch without external SMTP.
   */
  getSandboxOutbox(): readonly SentEmailRecord[] {
    return this.sandboxOutbox;
  }

  clearSandboxOutbox(): void {
    this.sandboxOutbox.length = 0;
  }

  private async dispatch(msg: OutboundEmailMessage): Promise<{ messageId: string }> {
    const mode = this.configService.get('NOTIFICATION_MODE', { infer: true });
    const from = this.configService.get('SMTP_FROM', { infer: true });

    if (this.transporter && (mode === 'smtp' || mode === 'live')) {
      const info = await this.transporter.sendMail({
        from,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      this.logger.log(`Email dispatched via SMTP template=${msg.template} messageId=${info.messageId}`);
      return { messageId: info.messageId };
    }

    const messageId = `sandbox_mail_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.sandboxOutbox.push({
      messageId,
      template: msg.template,
      locale: msg.locale,
      sentAt: new Date().toISOString(),
      to: msg.to,
      actionUrl: msg.actionUrl,
    });
    if (this.sandboxOutbox.length > 100) {
      this.sandboxOutbox.shift();
    }

    // Never log recipient email or raw action tokens.
    this.logger.log(`Email queued in sandbox mode template=${msg.template} locale=${msg.locale} messageId=${messageId}`);
    return { messageId };
  }

  private getVerificationCopy(locale: Locale, actionUrl: string) {
    if (locale === 'am') {
      return {
        subject: 'የSafeHer መለያዎን ያረጋግጡ',
        text: `እባክዎ ይህንን አገናኝ በመጫን የኢሜይል አድራሻዎን ያረጋግጡ (በ24 ሰዓት ውስጥ ያበቃል)፦ ${actionUrl}`,
        html: `<p>እባክዎ የSafeHer መለያዎን ለማረጋገጥ ከታች ያለውን አገናኝ ይጫኑ (በ24 ሰዓት ውስጥ ያበቃል)፦</p><p><a href="${actionUrl}">ኢሜይል አረጋግጥ</a></p>`,
      };
    }
    if (locale === 'om') {
      return {
        subject: 'Akkaawuntii SafeHer Keessan Mirkaneessaa',
        text: `Maaloo liinkii kana cuqaasuun imeelii keessan mirkaneessaa (sa'aatii 24 keessatti ni darba): ${actionUrl}`,
        html: `<p>Maaloo akkaawuntii SafeHer keessan mirkaneessuuf liinkii armaan gadii cuqaasaa (sa'aatii 24 keessatti ni darba):</p><p><a href="${actionUrl}">Imeelii Mirkaneessi</a></p>`,
      };
    }
    return {
      subject: 'Verify your SafeHer Ethiopia account',
      text: `Confirm your email address using this single-use link (expires in 24 hours): ${actionUrl}`,
      html: `<p>Confirm your SafeHer Ethiopia email address using this single-use link (expires in 24 hours):</p><p><a href="${actionUrl}">Verify Email Address</a></p>`,
    };
  }

  private getPasswordResetCopy(locale: Locale, actionUrl: string) {
    if (locale === 'am') {
      return {
        subject: 'የSafeHer የይለፍ ቃል ዳግም ማስጀመሪያ',
        text: `የይለፍ ቃልዎን ለመቀየር ይህንን አገናኝ ይጠቀሙ (በ15 ደቂቃ ውስጥ ያበቃል)፦ ${actionUrl}`,
        html: `<p>የይለፍ ቃልዎን ለመቀየር ይህንን አገናኝ ይጠቀሙ (በ15 ደቂቃ ውስጥ ያበቃል)፦</p><p><a href="${actionUrl}">የይለፍ ቃል ቀይር</a></p>`,
      };
    }
    if (locale === 'om') {
      return {
        subject: 'Jecha Icciitii SafeHer Haaromsi',
        text: `Jecha icciitii keessan jijjiiruuf liinkii kana fayyadamaa (daqiiqaa 15 keessatti ni darba): ${actionUrl}`,
        html: `<p>Jecha icciitii keessan jijjiiruuf liinkii kana fayyadamaa (daqiiqaa 15 keessatti ni darba):</p><p><a href="${actionUrl}">Jecha Icciitii Jijjiiri</a></p>`,
      };
    }
    return {
      subject: 'Reset your SafeHer Ethiopia password',
      text: `Use this single-use link to reset your password (expires in 15 minutes). If you did not request this, ignore this email: ${actionUrl}`,
      html: `<p>Use this single-use link to reset your password (expires in 15 minutes). If you did not request this, you can safely ignore this message:</p><p><a href="${actionUrl}">Reset Password</a></p>`,
    };
  }

  private getTrustedContactInviteCopy(locale: Locale, actionUrl: string) {
    if (locale === 'am') {
      return {
        subject: 'የSafeHer የታመነ ሰው ግብዣ',
        text: `አንድ የSafeHer ኢትዮጵያ ተጠቃሚ የታመነ ሰው እንዲሆኑ ጋብዘዎታል። ለመቀበል ወይም ላለመቀበል ይህን አገናኝ ይጠቀሙ (በ72 ሰዓት ውስጥ ያበቃል)፦ ${actionUrl}`,
        html: `<p>አንድ የSafeHer ኢትዮጵያ ተጠቃሚ የታመነ ሰው እንዲሆኑ ጋብዘዎታል። ለመቀበል ወይም ለመተው ይህን አገናኝ ይጫኑ፦</p><p><a href="${actionUrl}">ግብዣውን ይመልከቱ</a></p>`,
      };
    }
    if (locale === 'om') {
      return {
        subject: 'Affeerraa Nama Amanamaa SafeHer',
        text: `Fayyadamaan SafeHer Itoophiyaa tokko nama amanamaa akka taatan isin affeereera. Fudhachuuf ykn diduuf liinkii kana fayyadamaa: ${actionUrl}`,
        html: `<p>Fayyadamaan SafeHer Itoophiyaa tokko nama amanamaa akka taatan isin affeereera. Fudhachuuf ykn diduuf liinkii kana cuqaasaa:</p><p><a href="${actionUrl}">Affeerraa Ilaali</a></p>`,
      };
    }
    return {
      subject: 'SafeHer Ethiopia — Trusted Contact Invitation',
      text: `A SafeHer Ethiopia user invited you to be a trusted safety contact. Accept or decline/opt out here (expires in 72 hours): ${actionUrl}`,
      html: `<p>A SafeHer Ethiopia user invited you to be a trusted safety contact. No alerts will be sent unless you confirm. Accept or opt out here:</p><p><a href="${actionUrl}">Review Invitation</a></p>`,
    };
  }
}
