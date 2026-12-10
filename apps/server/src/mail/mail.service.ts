import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

// Envio de e-mail transacional (hoje: redefinição de senha).
//
// Dois transportes, escolhidos pelas variáveis de ambiente:
//  1) BREVO_API_KEY  -> API HTTPS do Brevo (api.brevo.com/v3/smtp/email).
//     Preferido em produção: o Railway (plano Hobby) bloqueia as portas SMTP
//     25/465/587 na saída, mas HTTPS passa normalmente.
//  2) SMTP_HOST/SMTP_USER/SMTP_PASS -> SMTP clássico via nodemailer (útil em
//     desenvolvimento local ou num host que permita SMTP).
// Sem nenhum dos dois, o link é apenas logado no servidor.
//
// Toda tentativa tem tempo limite: um provedor pendurado nunca pode travar a
// requisição HTTP de "esqueci a senha".
const TIMEOUT_MS = 15_000;

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private brevoKey = '';
  private from: { name: string; email: string };

  constructor(private config: ConfigService) {
    this.from = parseFrom(config.get<string>('MAIL_FROM', 'Nexus <no-reply@nexus.local>'));
    this.brevoKey = (config.get<string>('BREVO_API_KEY', '') || '').trim();

    const host = config.get<string>('SMTP_HOST', '');
    const port = parseInt(config.get<string>('SMTP_PORT', '587'), 10);
    const user = config.get<string>('SMTP_USER', '');
    const pass = config.get<string>('SMTP_PASS', '');

    if (this.brevoKey) {
      this.logger.log('E-mail via API HTTPS do Brevo');
    } else if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465, // 465 = TLS implícito; 587 = STARTTLS
        auth: { user, pass },
        connectionTimeout: TIMEOUT_MS,
        greetingTimeout: TIMEOUT_MS,
        socketTimeout: TIMEOUT_MS,
      });
      this.logger.log(`SMTP configurado (${host}:${port})`);
    } else {
      this.logger.warn('E-mail não configurado (BREVO_API_KEY ou SMTP_*) — links serão apenas logados');
    }
  }

  get configured(): boolean {
    return !!this.brevoKey || !!this.transporter;
  }

  async sendPasswordReset(email: string, resetLink: string) {
    await this.sendBranded(email, {
      subject: 'Nexus — redefinição de senha',
      text: `Você pediu para redefinir sua senha no Nexus.\n\nAbra este link (válido por 1 hora):\n${resetLink}\n\nSe não foi você, ignore este e-mail.`,
      lead: 'Você pediu para redefinir sua senha.',
      button: 'Redefinir minha senha',
      link: resetLink,
      foot: 'O link vale por 1 hora. Se não foi você, ignore este e-mail.',
      kind: 'reset',
    });
  }

  async sendEmailVerification(email: string, verifyLink: string, name: string) {
    await this.sendBranded(email, {
      subject: 'Nexus — confirme seu e-mail',
      text: `Oi, ${name}! Falta só confirmar seu e-mail para usar o Nexus.\n\nAbra este link (válido por 24 horas):\n${verifyLink}\n\nSe não foi você quem criou a conta, ignore este e-mail.`,
      lead: `Oi, ${escapeHtml(name)}! Falta só confirmar seu e-mail para começar a usar o Nexus.`,
      button: 'Confirmar meu e-mail',
      link: verifyLink,
      foot: 'O link vale por 24 horas. Se não foi você quem criou a conta, ignore este e-mail.',
      kind: 'verificação',
    });
  }

  /** Aviso interno para a equipe (ex.: alguém ganhou um prêmio real na roleta). */
  async sendAvisoEquipe(email: string, assunto: string, texto: string, link: string) {
    await this.sendBranded(email, {
      subject: `Nexus — ${assunto}`,
      text: `${texto}\n\n${link}`,
      lead: escapeHtml(texto),
      button: 'Abrir o Nexus',
      link,
      foot: 'Aviso automático para a equipe do Nexus.',
      kind: 'aviso da equipe',
    });
  }

  // Modelo único dos e-mails do Nexus: texto + botão à esquerda, mascote à direita.
  // Tabela em vez de flex/grid: é o que os clientes de e-mail (Gmail, Outlook) respeitam.
  private async sendBranded(
    email: string,
    o: { subject: string; text: string; lead: string; button: string; link: string; foot: string; kind: string },
  ) {
    // Mascote servido pelo próprio site (mesmo domínio do link)
    const mascote = `${new URL(o.link).origin}/email/mascote-senha.png?v=2`;
    const html = `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"
             style="max-width:540px;margin:0 auto;background:#120d1c;border-radius:16px;font-family:Arial,sans-serif;color:#e8e0f0">
        <tr>
          <td valign="middle" style="padding:24px 8px 24px 24px">
            <h2 style="margin:0 0 4px;color:#fff">Nexus <span style="color:#ff6a00">Link</span></h2>
            <p style="color:#b3a8bf">${o.lead}</p>
            <p style="margin:24px 0">
              <a href="${o.link}"
                 style="display:inline-block;padding:13px 26px;border-radius:12px;background:#ff6a00;background:linear-gradient(110deg,#ff6a00,#7a2cff);color:#fff;text-decoration:none;font-weight:bold">
                ${o.button}
              </a>
            </p>
            <p style="color:#8a8095;font-size:12px;margin:0">${o.foot}</p>
          </td>
          <td width="138" valign="bottom" align="right" style="padding:10px 16px 0 0">
            <img src="${mascote}" width="122" height="250" alt=""
                 style="display:block;border:0;width:122px;height:250px">
          </td>
        </tr>
      </table>`;

    if (!this.configured) {
      this.logger.warn(`[sem e-mail] Link de ${o.kind} para ${email}: ${o.link}`);
      return;
    }
    try {
      if (this.brevoKey) await this.sendViaBrevo(email, o.subject, o.text, html);
      else await this.sendViaSmtp(email, o.subject, o.text, html);
      this.logger.log(`E-mail de ${o.kind} enviado para ${email}`);
    } catch (err: any) {
      // Falha de envio não pode quebrar o fluxo (nem revelar nada ao cliente)
      this.logger.error(`Falha ao enviar e-mail para ${email}: ${err?.message}`);
    }
  }

  private async sendViaBrevo(to: string, subject: string, text: string, html: string) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': this.brevoKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: this.from,
          to: [{ email: to }],
          subject,
          textContent: text,
          htmlContent: html,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Brevo HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendViaSmtp(to: string, subject: string, text: string, html: string) {
    await this.transporter!.sendMail({
      from: `${this.from.name} <${this.from.email}>`,
      to,
      subject,
      text,
      html,
    });
  }
}

// "Nexus <x@y.com>" -> { name: 'Nexus', email: 'x@y.com' }; "x@y.com" -> { name: 'Nexus', email }
function parseFrom(raw: string): { name: string; email: string } {
  const m = raw.match(/^\s*(?:"?([^"<]*)"?\s*)?<([^>]+)>\s*$/);
  if (m) return { name: (m[1] || 'Nexus').trim(), email: m[2].trim() };
  return { name: 'Nexus', email: raw.trim() };
}

// Nomes escolhidos pelo usuário vão para o HTML do e-mail
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}
