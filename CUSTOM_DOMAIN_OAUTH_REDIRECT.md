# How to Show blot.dev Domain in Google OAuth Consent Screen

Currently, Google's OAuth consent screen shows:
```
https://jiklkgvobzaaeinivwhm.supabase.co/auth/v1/callback
```

You want it to show:
```
https://blot.dev/auth/callback
```

## 🔍 Why This Happens

Supabase handles the OAuth flow internally:
1. User clicks "Login with Google"
2. Supabase redirects to Google with its own callback URL (`*.supabase.co/auth/v1/callback`)
3. Google shows this URL in the consent screen
4. After consent, Google redirects to Supabase
5. Supabase exchanges the code for tokens
6. Supabase then redirects to your app (`blot.dev/auth/callback`)

The redirect URI shown in Google's consent screen is what **Supabase sends to Google**, not what you configure in your code.

## ✅ Solution Options

### Option 1: Use Supabase Custom Domain (Recommended)

If you have a Supabase Pro plan or higher, you can set up a custom domain for Supabase, which will allow you to use `blot.dev` for the OAuth callback.

**Steps:**
1. Go to Supabase Dashboard → **Settings** → **Custom Domains**
2. Add `auth.blot.dev` or `api.blot.dev` as a custom domain (subdomain)
3. Configure DNS records as instructed by Supabase
4. Update the redirect URI in Google Console to use your custom domain
5. Update Supabase provider settings

**Note:** This requires DNS access and Supabase Pro plan or higher.

### Option 2: Configure Custom Redirect URI in Supabase

Some Supabase configurations allow you to specify a custom redirect URI for OAuth providers.

**Try this:**
1. Go to Supabase Dashboard → **Authentication** → **Providers** → **Google**
2. Look for a "Redirect URI" or "Custom Redirect URI" field
3. If available, set it to: `https://blot.dev/auth/callback`
4. However, you'll still need to keep `https://jiklkgvobzaaeinivwhm.supabase.co/auth/v1/callback` in Google Console as well

**Limitation:** Supabase may still use its own callback internally, so Google will show the Supabase URL.

### Option 3: Direct OAuth Implementation (Advanced)

Bypass Supabase's OAuth handler and implement Google OAuth directly in your app.

**Pros:**
- Full control over redirect URIs
- Can show `blot.dev` in Google consent screen

**Cons:**
- Requires implementing OAuth flow manually
- Need to handle token exchange yourself
- Must integrate with Supabase Auth manually after getting tokens

This would require:
1. Creating a custom OAuth flow that redirects directly to `blot.dev/auth/callback`
2. Handling the authorization code exchange yourself
3. Creating a Supabase session manually with the Google tokens

### Option 4: Accept Supabase URL (Simplest)

Keep the current setup but ensure the final redirect shows `blot.dev`.

**What users will see:**
- Google consent screen: `https://jiklkgvobzaaeinivwhm.supabase.co/auth/v1/callback` ⚠️
- After login: `https://blot.dev` ✅

**Pros:**
- Works immediately
- No additional configuration needed
- Still secure

**Cons:**
- Shows Supabase URL in Google consent screen

## 🎯 Recommended Approach

For most users, **Option 4** (accepting the Supabase URL) is the simplest and most practical solution. The Supabase URL is only shown briefly in Google's consent screen, and users are immediately redirected to your `blot.dev` domain after authentication.

If you need a branded experience, **Option 1** (Supabase Custom Domain) is the best long-term solution, but requires:
- Supabase Pro plan or higher
- DNS access to configure subdomain
- Additional setup time

## 🔧 If You Have Supabase Custom Domain Feature

1. **Set up custom domain in Supabase:**
   - Dashboard → Settings → Custom Domains
   - Add a subdomain like `auth.blot.dev`
   - Configure DNS as instructed

2. **Update Google Console:**
   - Change redirect URI to: `https://auth.blot.dev/auth/v1/callback`
   - Or: `https://blot.dev/auth/v1/callback` (if using root domain)

3. **Update Supabase Configuration:**
   - Authentication → URL Configuration
   - Update to use your custom domain

## 📝 Current Configuration

Based on your setup, make sure these are configured:

**Google Cloud Console - Authorized Redirect URIs:**
```
https://jiklkgvobzaaeinivwhm.supabase.co/auth/v1/callback  (Required - Supabase needs this)
https://blot.dev/auth/callback  (Your app's final redirect)
```

**Supabase Dashboard - Redirect URLs:**
```
https://blot.dev/auth/callback  (Where users land after OAuth)
```

The flow will be:
1. Google consent screen shows: `jiklkgvobzaaeinivwhm.supabase.co/auth/v1/callback` ⚠️
2. After consent, redirects to Supabase
3. Supabase processes auth and redirects to: `blot.dev/auth/callback` ✅

---

**Bottom Line:** The Supabase URL in Google's consent screen is normal behavior. Users will still be redirected to your `blot.dev` domain after authentication. If you need to completely hide the Supabase URL, you'll need Supabase's custom domain feature or implement OAuth directly.

