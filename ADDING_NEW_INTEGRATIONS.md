# Adding New Platform Integrations

This guide shows you how to add new OAuth integrations using the reusable popup system.

## 🎯 Overview

The popup OAuth system is **fully reusable**. To add a new platform (like TikTok, LinkedIn, etc.), you just need to:

1. Create authorize route
2. Create callback route
3. Add environment variables
4. Update the integrations list

That's it! The popup handler, UI, and database schema are already built.

---

## 📝 Step-by-Step: Add New Platform

Let's say you want to add **TikTok**:

### **Step 1: Create Authorize Route**

Create: `src/app/api/integrations/tiktok/authorize/route.js`

```javascript
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import crypto from "crypto";

export async function GET(request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      return NextResponse.redirect(new URL('/sign-in', request.url));
    }

    // Check credentials
    if (!process.env.TIKTOK_CLIENT_KEY) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=tiktok_not_configured&platform=tiktok', request.url)
      );
    }

    // Generate state
    const state = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    
    await supabase.from('oauth_states').insert({
      user_id: user.id,
      state,
      platform: 'tiktok',
      expires_at: expiresAt
    });

    // Build OAuth URL (check TikTok docs for exact URL)
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/integrations/tiktok/callback`;
    
    const params = new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY,
      scope: 'user.info.basic,video.list',
      redirect_uri: redirectUri,
      state,
      response_type: 'code'
    });

    const authUrl = `https://www.tiktok.com/auth/authorize?${params}`;
    return NextResponse.redirect(authUrl);
  } catch (error) {
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=authorization_failed&platform=tiktok', request.url)
    );
  }
}
```

### **Step 2: Create Callback Route**

Create: `src/app/api/integrations/tiktok/callback/route.js`

```javascript
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');

    if (!code || !state) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=missing_params&platform=tiktok', request.url)
      );
    }

    const supabase = await createClient();
    
    // Verify state
    const { data: stateData, error: stateError } = await supabase
      .from('oauth_states')
      .select('*')
      .eq('state', state)
      .eq('platform', 'tiktok')
      .single();
      
    if (stateError || !stateData) {
      return NextResponse.redirect(
        new URL('/integrations/callback-success?error=invalid_state&platform=tiktok', request.url)
      );
    }

    // Exchange code for token (check TikTok docs for exact endpoint)
    const tokenResponse = await fetch('https://open-api.tiktok.com/oauth/access_token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY,
        client_secret: process.env.TIKTOK_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code'
      })
    });

    const tokens = await tokenResponse.json();
    
    // Get user profile (check TikTok docs)
    const profileResponse = await fetch(
      `https://open-api.tiktok.com/user/info/?access_token=${tokens.access_token}`
    );
    const profile = await profileResponse.json();

    // Save to database
    await supabase.from('user_integrations').upsert({
      user_id: stateData.user_id,
      platform: 'tiktok',
      platform_user_id: profile.data.user.union_id,
      platform_username: profile.data.user.display_name,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      is_active: true,
      metadata: profile.data.user
    }, { onConflict: 'user_id,platform' });

    await supabase.from('oauth_states').delete().eq('state', state);

    return NextResponse.redirect(
      new URL('/integrations/callback-success?platform=tiktok', request.url)
    );
  } catch (error) {
    return NextResponse.redirect(
      new URL('/integrations/callback-success?error=callback_failed&platform=tiktok', request.url)
    );
  }
}
```

### **Step 3: Add to Integrations Page**

In `src/app/(app)/(backdash)/integrations/page.jsx`:

```javascript
// Move from comingSoonIntegrations to mvpIntegrations
const mvpIntegrations = [
  // ... existing platforms
  {
    id: "tiktok",
    name: "TikTok",
    description: "Manage TikTok content and advertising",
    icon: "🎵",
    features: ["Video posts", "TikTok ads", "Trend insights"],
    available: true, // ← Change to true
  },
];
```

### **Step 4: Add Environment Variables**

`.env.local`:
```bash
TIKTOK_CLIENT_KEY=your_client_key
TIKTOK_CLIENT_SECRET=your_client_secret
```

Vercel:
- Add same variables in Vercel dashboard

### **Step 5: Update Integration State**

```javascript
const [connectedIntegrations, setConnectedIntegrations] = useState({
  meta: false,
  instagram: false,
  x: false,
  tiktok: false, // ← Add new platform
});
```

---

## 🎨 That's It!

The popup system handles **everything else automatically**:

- ✅ Opens popup window
- ✅ Handles OAuth flow
- ✅ Shows success/error page
- ✅ Sends message to parent window
- ✅ Closes popup
- ✅ Reloads integrations list
- ✅ Shows success message

---

## 🔑 Platform-Specific Configurations

Each platform has slightly different OAuth implementations:

### **X (Twitter)**
- Uses OAuth 2.0 with PKCE
- Scopes: `tweet.read tweet.write users.read offline.access`
- Token endpoint: `https://api.twitter.com/2/oauth2/token`
- Docs: https://developer.twitter.com/en/docs/authentication/oauth-2-0

### **Meta (Facebook)**
- Uses OAuth 2.0
- Scopes: `pages_manage_posts,pages_read_engagement`
- Token endpoint: `https://graph.facebook.com/v18.0/oauth/access_token`
- Docs: https://developers.facebook.com/docs/facebook-login

### **Instagram**
- Uses Meta's OAuth (same system)
- Scopes: `instagram_basic,instagram_content_publish`
- Same endpoints as Meta
- Docs: https://developers.facebook.com/docs/instagram-basic-display-api

### **TikTok**
- Uses OAuth 2.0
- Scopes: `user.info.basic,video.list,video.upload`
- Token endpoint: `https://open-api.tiktok.com/oauth/access_token/`
- Docs: https://developers.tiktok.com/doc/login-kit-web

### **LinkedIn**
- Uses OAuth 2.0
- Scopes: `r_liteprofile w_member_social`
- Token endpoint: `https://www.linkedin.com/oauth/v2/accessToken`
- Docs: https://docs.microsoft.com/en-us/linkedin/shared/authentication/authentication

---

## 📋 Checklist for New Platform

- [ ] Get OAuth credentials from platform developer portal
- [ ] Add credentials to `.env.local`
- [ ] Create `/api/integrations/{platform}/authorize/route.js`
- [ ] Create `/api/integrations/{platform}/callback/route.js`
- [ ] Update callback URL in platform developer portal
- [ ] Move platform from `comingSoonIntegrations` to `mvpIntegrations`
- [ ] Add platform to `connectedIntegrations` state
- [ ] Test OAuth flow in popup
- [ ] Add to Vercel environment variables
- [ ] Test in production

---

## 🎉 Benefits of This System

1. **Reusable**: Same code for all platforms
2. **Better UX**: Popup stays on page, no full redirect
3. **Secure**: CSRF protection, state tokens, RLS
4. **Scalable**: Easy to add new platforms
5. **Maintainable**: All OAuth logic in one place
6. **User-friendly**: Auto-closing popup, success messages

---

## Example: How Easy It Is

To add Pinterest tomorrow:
1. Copy X authorize/callback routes
2. Change "x" to "pinterest"
3. Update OAuth URLs to Pinterest's
4. Add to mvpIntegrations
5. Done! ✅

No other code changes needed!

