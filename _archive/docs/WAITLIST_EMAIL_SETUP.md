# Waitlist Email Setup Guide

This guide explains how to set up email sending for waitlist signups using Resend.

## 📧 Overview

When users sign up for the waitlist, they will automatically receive a welcome email confirmation. The email is sent using [Resend](https://resend.com), a modern email API service.

## 🚀 Setup Steps

### 1. Create a Resend Account

1. Go to [resend.com](https://resend.com) and sign up for a free account
2. The free tier includes:
   - 3,000 emails/month
   - 100 emails/day
   - API access

### 2. Get Your API Key

1. After signing up, go to the [Resend Dashboard](https://resend.com/api-keys)
2. Click "Create API Key"
3. Give it a name (e.g., "Blot Waitlist")
4. Copy the API key (you'll only see it once!)

### 3. Verify Your Domain (Optional but Recommended)

For production, you should verify your domain:

1. Go to [Resend Domains](https://resend.com/domains)
2. Click "Add Domain"
3. Enter your domain (e.g., `blot.dev`)
4. Add the DNS records Resend provides to your domain's DNS settings
5. Wait for verification (usually takes a few minutes)

**Note:** For development/testing, you can use Resend's test domain: `onboarding@resend.dev`

### 4. Set Environment Variables

Add these to your `.env.local` file (for local development) and Vercel environment variables (for production):

```bash
# Resend API Key (required)
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxx

# From email address (optional - defaults to onboarding@resend.dev)
# Use your verified domain for production: noreply@yourdomain.com
RESEND_FROM_EMAIL=Blot <noreply@blot.dev>
```

### 5. Add to Vercel (Production)

1. Go to your Vercel project dashboard
2. Navigate to **Settings** → **Environment Variables**
3. Add:
   - `RESEND_API_KEY` = your Resend API key
   - `RESEND_FROM_EMAIL` = your from email (e.g., `Blot <noreply@blot.dev>`)
4. Redeploy your application

## ✅ Testing

### Test Locally

1. Make sure your `.env.local` has `RESEND_API_KEY` set
2. Start your dev server: `npm run dev`
3. Submit a test email through the waitlist form
4. Check your email inbox (and spam folder)

### Test Email Sending

You can test the email function directly:

```javascript
// In a test file or API route
import { sendWaitlistConfirmationEmail } from '@/lib/email';

const result = await sendWaitlistConfirmationEmail('test@example.com');
console.log(result);
```

## 🔧 How It Works

1. User submits email on waitlist form
2. Email is saved to Supabase `waitlist` table
3. If save is successful, confirmation email is sent via Resend
4. If email sending fails, the user is still added to waitlist (non-blocking)

## 📝 Email Template

The welcome email includes:
- Welcome message
- Brief description of Blot
- Launch date (January 2026)
- Professional HTML and plain text versions

You can customize the email template in `src/lib/email.js` in the `sendWaitlistConfirmationEmail` function.

## 🎨 Customizing the Email

Edit `src/lib/email.js` to customize:
- Email subject
- HTML content
- Plain text content
- From name/address

## 🚨 Troubleshooting

### Email Not Sending

1. **Check API Key**: Make sure `RESEND_API_KEY` is set correctly
2. **Check Logs**: Look at Vercel function logs or local console for errors
3. **Check Spam**: Emails might go to spam initially
4. **Domain Verification**: If using custom domain, ensure it's verified in Resend

### Common Errors

- `"Email service not configured"`: `RESEND_API_KEY` is missing
- `"Invalid API key"`: Check your Resend API key
- `"Domain not verified"`: Verify your domain in Resend dashboard

## 🔄 Alternative Email Services

If you prefer a different email service, you can replace Resend with:

- **SendGrid**: Similar setup, also has free tier
- **Mailgun**: Another popular option
- **Postmark**: Great for transactional emails
- **AWS SES**: If you're already using AWS

You'll need to update `src/lib/email.js` to use the new service's API.

## 📊 Monitoring

Resend provides analytics in their dashboard:
- Email delivery rates
- Open rates (if tracking enabled)
- Bounce rates
- Click rates

## 🔒 Security Notes

- Never commit `RESEND_API_KEY` to git
- Use environment variables for all secrets
- Rotate API keys periodically
- Use domain verification for production

## 💰 Pricing

- **Free Tier**: 3,000 emails/month (perfect for getting started)
- **Pro**: $20/month for 50,000 emails
- See [Resend Pricing](https://resend.com/pricing) for details

---

**Need Help?** Check the [Resend Documentation](https://resend.com/docs) or [Supabase Email Guide](https://supabase.com/docs/guides/auth/auth-smtp)

