# Google OAuth Setup Guide

This guide walks you through configuring Google OAuth after creating a new Google Cloud project.

## 📋 Prerequisites

- New Google Cloud Console project created
- Supabase project access
- Your application URLs (local and production)

---

## 🔧 Step 1: Configure Google Cloud Console OAuth Credentials

### 1.1 Enable Google+ API (if needed)
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select your new project
3. Navigate to **APIs & Services** > **Library**
4. Search for "Google+ API" and enable it (if available, or skip if deprecated)
5. Make sure **Google Identity Services API** is enabled

### 1.2 Create OAuth 2.0 Credentials
1. Navigate to **APIs & Services** > **Credentials**
2. Click **+ CREATE CREDENTIALS** > **OAuth client ID**
3. If prompted, configure the OAuth consent screen first:
   - Choose **External** user type (unless you have Google Workspace)
   - Fill in app information:
     - App name: "Blot" (or your app name)
     - User support email: Your email
     - Developer contact: Your email
   - Add scopes (if requested):
     - `openid`
     - `email`
     - `profile`
   - Add test users (if in testing mode)
   - Save and continue

### 1.3 Create OAuth Client ID
1. Click **+ CREATE CREDENTIALS** > **OAuth client ID**
2. Select **Web application** as the application type
3. Name it: "Blot Web Client" (or your preference)
4. **Authorized JavaScript origins** (add all your URLs):
   ```
   http://localhost:3000
   https://blot.dev
   https://your-supabase-project.supabase.co
   ```
   - Replace `your-supabase-project.supabase.co` with your Supabase project URL

5. **Authorized redirect URIs** (add these):
   ```
   http://localhost:3000/auth/callback
   https://blot.dev/auth/callback
   https://your-supabase-project.supabase.co/auth/v1/callback
   ```
   - The `/auth/callback` is your app's callback route
   - The Supabase URL is where Supabase handles the OAuth flow

6. Click **CREATE**
7. **Copy your Client ID and Client Secret** - you'll need these for Supabase

---

## 🔐 Step 2: Configure Supabase Dashboard

### 2.1 Navigate to Supabase Authentication Settings
1. Go to your [Supabase Dashboard](https://app.supabase.com/)
2. Select your project
3. Go to **Authentication** > **Providers**
4. Find **Google** in the list

### 2.2 Enable and Configure Google Provider
1. Toggle **Google** to **Enabled**
2. Enter your **Client ID (for OAuth)** from Step 1.3
3. Enter your **Client Secret (for OAuth)** from Step 1.3
4. Click **Save**

### 2.3 Configure Redirect URLs in Supabase

**Where to find this:**
1. In Supabase Dashboard, go to **Authentication** > **URL Configuration**
2. You'll see two settings:

**Site URL:**
- This is your app's base URL
- Local: `http://localhost:3000`
- Production: `https://blot.dev`
- Click the **edit/pencil icon** to change it

**Redirect URLs (whitelist):**
- This is where you add allowed callback URLs
- Click **+ Add URL** to add new redirect URLs
- Add these URLs:
  ```
  http://localhost:3000/auth/callback
  https://blot.dev/auth/callback
  ```
- You can add multiple URLs (one per line)
- Click **Save** after adding URLs

**Important Notes:**
- The redirect URL in your code (`/auth/callback`) must match one of the URLs in this whitelist
- Supabase will reject redirects to URLs not in this list
- Always include both local and production URLs

---

## 📝 Step 3: Update Environment Variables (Optional)

If you're using environment variables for Supabase configuration, make sure they're set:

```bash
# In your .env.local or production environment
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
NEXT_PUBLIC_APP_URL=https://blot.dev  # For production
```

**Note:** Google OAuth credentials are stored in Supabase Dashboard, not in your local `.env` file.

---

## ✅ Step 4: Verify Configuration

### 4.1 Check Redirect URLs Match
Ensure these match in both places:

**Google Cloud Console:**
- ✅ `http://localhost:3000/auth/callback`
- ✅ `https://blot.dev/auth/callback`
- ✅ `https://your-supabase-project.supabase.co/auth/v1/callback`

**Supabase Dashboard:**
- ✅ `http://localhost:3000/auth/callback`
- ✅ `https://blot.dev/auth/callback`

### 4.2 Test Local OAuth Flow
1. Start your dev server: `npm run dev`
2. Navigate to `/sign-in` or `/sign-up`
3. Click **"Log in with Google"** or **"Sign up with Google"**
4. You should be redirected to Google's sign-in page
5. After signing in, you should be redirected back to `/auth/callback`
6. Check browser console for any errors

### 4.3 Common Issues to Check
- ❌ **"redirect_uri_mismatch"**: Redirect URI in Google Console doesn't match
- ❌ **"invalid_client"**: Client ID or Secret is incorrect in Supabase
- ❌ **"access_denied"**: OAuth consent screen not configured or app not verified

---

## 🔄 Step 5: Update Production Settings

### 5.1 Update Production Redirect URLs
When deploying to production:
1. Add your production domain to Google Cloud Console redirect URIs
2. Update Supabase Site URL to production domain
3. Test OAuth flow in production

### 5.2 OAuth Consent Screen (for Production)
If your app goes public:
1. Complete OAuth consent screen verification in Google Cloud Console
2. This may require app verification if using sensitive scopes
3. Publishing may take 7-14 days for review

---

## 📍 Key Files in Your Codebase

Your code already handles Google OAuth through Supabase. Key files:

1. **`src/hooks/useSignup.js`** - Google signup handler
2. **`src/hooks/useLogin.js`** - Google login handler  
3. **`src/app/(auth)/auth/callback/route.jsx`** - OAuth callback handler
4. **`src/components/auth/GoogleAuthButton.jsx`** - Google auth button component

**No code changes needed** - just update the credentials in Supabase Dashboard!

---

## 🆘 Troubleshooting

### Issue: "redirect_uri_mismatch"
**Solution:** Make sure the redirect URI in Google Console exactly matches what Supabase uses:
- Check Supabase logs for the exact redirect URI being used
- Ensure trailing slashes match
- Ensure `http` vs `https` matches

### Issue: "invalid_client"
**Solution:** 
- Double-check Client ID and Secret in Supabase Dashboard
- Ensure no extra spaces when copying/pasting
- Verify you're using the Web Application credentials (not iOS/Android)

### Issue: OAuth popup closes immediately
**Solution:**
- Check browser console for errors
- Verify redirect URIs are configured correctly
- Ensure Supabase project is not paused

### Issue: Users see "App isn't verified" warning
**Solution:**
- This is normal for apps in testing mode
- Add test users in Google Cloud Console OAuth consent screen
- For production, complete app verification process

---

## ✨ Quick Checklist

- [ ] Google Cloud Console project created
- [ ] OAuth 2.0 credentials created (Web Application type)
- [ ] Authorized redirect URIs added in Google Console
- [ ] Client ID and Secret copied
- [ ] Google provider enabled in Supabase Dashboard
- [ ] Client ID and Secret entered in Supabase
- [ ] Redirect URLs configured in Supabase
- [ ] Tested local OAuth flow
- [ ] Production URLs configured (when deploying)

---

**You're all set!** Google OAuth should now work with your new project.

