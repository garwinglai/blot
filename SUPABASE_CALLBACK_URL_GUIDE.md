# How to Change OAuth Callback URL in Supabase

This guide shows you exactly how to change the OAuth callback URL in Supabase Dashboard.

## 📍 Where to Find Callback URL Settings

1. Go to [Supabase Dashboard](https://app.supabase.com/)
2. Select your project
3. Navigate to **Authentication** (left sidebar)
4. Click on **URL Configuration** tab

## 🔧 Step-by-Step: Changing Callback URLs

### Step 1: Access URL Configuration
- In the Supabase Dashboard, go to: **Authentication** → **URL Configuration**
- You'll see two main sections:
  - **Site URL** (base URL of your app)
  - **Redirect URLs** (whitelist of allowed callback URLs)

### Step 2: Update Site URL (if needed)
1. Click the **pencil/edit icon** next to **Site URL**
2. Enter your app's base URL:
   - **Local development**: `http://localhost:3000`
   - **Production**: `https://blot.dev`
3. Click **Save**

### Step 3: Add/Update Redirect URLs
1. Scroll down to **Redirect URLs** section
2. Click **+ Add URL** button (or edit existing URL)
3. Enter your callback URL:
   ```
   http://localhost:3000/auth/callback
   ```
   Or for production:
   ```
   https://blot.dev/auth/callback
   ```
4. Click **Save** after adding each URL

### Step 4: Remove Old URLs (if needed)
- Click the **trash/delete icon** next to any URL you want to remove
- Confirm deletion

## 📝 Important Notes

### Your Current Callback Path
Based on your code, the callback URL path is:
- **Path**: `/auth/callback`
- **Full URL**: `{your-site-url}/auth/callback`

### Multiple Environments
Add both local and production URLs:
```
http://localhost:3000/auth/callback
https://blot.dev/auth/callback
```

### Exact Match Required
- The redirect URL in your code **must exactly match** one of the URLs in the whitelist
- Include protocol (`http://` or `https://`)
- Include the full path (`/auth/callback`)
- No trailing slashes unless you have them in your code

## 🔍 Verify Your Current Callback URL

In your code (`src/hooks/useSignup.js` and `src/hooks/useLogin.js`), the redirect URL is:

```javascript
redirectTo: `${window.location.origin}/auth/callback`
```

This means:
- **Local**: `http://localhost:3000/auth/callback`
- **Production**: `https://blot.dev/auth/callback`

Make sure these exact URLs are in your Supabase Redirect URLs list!

## ✅ Quick Checklist

After updating:
- [ ] Site URL is set to your app's base URL
- [ ] Redirect URLs include `/auth/callback` path
- [ ] Both local and production URLs are added
- [ ] URLs match exactly what's in your code
- [ ] Clicked **Save** after making changes

## 🆘 Troubleshooting

### Error: "redirect_uri_mismatch"
**Cause:** The redirect URL in your code doesn't match what's in Supabase whitelist.

**Solution:**
1. Check the exact URL being used (check browser console or network tab)
2. Add that exact URL to Supabase Redirect URLs
3. Ensure no typos (http vs https, trailing slashes, etc.)

### Error: "Invalid redirect URL"
**Cause:** The URL format is incorrect.

**Solution:**
- Make sure you include the protocol (`http://` or `https://`)
- Include the full domain and path
- No spaces before/after the URL

### OAuth works locally but not in production
**Cause:** Production URL not added to whitelist.

**Solution:**
- Add your production callback URL to Supabase Redirect URLs
- Ensure Site URL is set to your production domain

## 📸 Visual Guide

The Supabase Dashboard URL Configuration page looks like this:

```
┌─────────────────────────────────────┐
│ Authentication > URL Configuration  │
├─────────────────────────────────────┤
│                                     │
│ Site URL                            │
│ ┌─────────────────────────────────┐ │
│ │ https://blot.dev           [✏️]│ │
│ └─────────────────────────────────┘ │
│                                     │
│ Redirect URLs                       │
│ ┌─────────────────────────────────┐ │
│ │ http://localhost:3000/...   [🗑️]│ │
│ │ https://blot.dev/...        [🗑️]│ │
│ │                                    │
│ │ [+ Add URL]                        │
│ └─────────────────────────────────┘ │
│                                     │
│           [Save]                    │
└─────────────────────────────────────┘
```

---

**That's it!** Once you've added the correct callback URLs to Supabase, OAuth will work properly.

