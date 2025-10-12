# X (Twitter) Integration Setup Guide

## ✅ What's Been Implemented

The X integration is now fully set up with:

1. **Database Tables**
   - `user_integrations` - Stores connected platform credentials
   - `oauth_states` - Temporary OAuth state tokens for security

2. **API Routes**
   - `/api/integrations/x/authorize` - Initiates OAuth flow
   - `/api/integrations/x/callback` - Handles OAuth callback

3. **Frontend**
   - Updated IntegrationsPage to load connected integrations
   - Connect/Disconnect functionality
   - Success/error messaging

---

## 🚀 Setup Steps

### 1. Run Database Migration

You need to create the database tables in Supabase:

```bash
# Option A: Using Supabase CLI (recommended)
npx supabase db push

# Option B: Manual - Copy the SQL from the migration file
# Go to: supabase/migrations/20251012_create_integrations_tables.sql
# Run it in Supabase SQL Editor at: https://supabase.com/dashboard/project/YOUR_PROJECT/sql
```

### 2. Verify Environment Variables

Make sure your `.env.local` has:

```bash
# X (Twitter) OAuth
X_CLIENT_ID=your_x_client_id
X_CLIENT_SECRET=your_x_client_secret

# App URL (important for OAuth callback)
NEXT_PUBLIC_APP_URL=http://localhost:3000  # or your production URL

# Supabase (should already exist)
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

### 3. Update X Developer App Settings

In your X Developer Portal (https://developer.twitter.com/en/portal/dashboard):

1. Go to your app settings
2. Add these **Callback URLs**:
   ```
   http://localhost:3000/api/integrations/x/callback
   https://your-domain.vercel.app/api/integrations/x/callback
   ```
3. Add these **Website URLs**:
   ```
   http://localhost:3000
   https://your-domain.vercel.app
   ```

### 4. Deploy to Vercel (Production)

Add these environment variables in Vercel:
- `X_CLIENT_ID`
- `X_CLIENT_SECRET`
- `NEXT_PUBLIC_APP_URL` (set to your Vercel URL)

---

## 🧪 Testing the Integration

1. **Start your dev server**
   ```bash
   npm run dev
   ```

2. **Navigate to Integrations page**
   - Go to: http://localhost:3000/integrations
   - Sign in if needed

3. **Click "Connect X"**
   - You'll be redirected to X OAuth
   - Authorize the app
   - You'll be redirected back with success message

4. **Verify in Database**
   ```sql
   -- Run in Supabase SQL Editor
   SELECT * FROM user_integrations WHERE platform = 'x';
   ```

---

## 🔧 How It Works

### OAuth Flow:
```
1. User clicks "Connect X"
   ↓
2. /api/integrations/x/authorize
   - Generates secure state token
   - Stores in oauth_states table
   - Redirects to X OAuth
   ↓
3. User authorizes on X
   ↓
4. X redirects to /api/integrations/x/callback
   - Verifies state token
   - Exchanges code for access token
   - Fetches X user profile
   - Saves to user_integrations table
   ↓
5. Redirects to /integrations?connected=x
   - Shows success message
   - Displays "Connected" status
```

### Security Features:
- ✅ PKCE (Proof Key for Code Exchange)
- ✅ State token for CSRF protection
- ✅ Expiring OAuth states (10 min)
- ✅ Row Level Security (RLS) in Supabase
- ✅ Server-side only token handling

---

## 📝 Using the Access Token

To use the X API with the stored token:

```javascript
// In any API route
import { createClient } from "@/utils/supabase/server";

export async function POST(request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  // Get user's X access token
  const { data: integration } = await supabase
    .from('user_integrations')
    .select('access_token, platform_username')
    .eq('user_id', user.id)
    .eq('platform', 'x')
    .eq('is_active', true)
    .single();
    
  if (!integration) {
    return Response.json({ error: 'X not connected' }, { status: 400 });
  }
  
  // Use token to call X API
  const response = await fetch('https://api.twitter.com/2/tweets', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${integration.access_token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text: "Hello from Lumi AI!"
    })
  });
  
  const data = await response.json();
  return Response.json(data);
}
```

---

## 🐛 Troubleshooting

### "X not configured" error
- Check `X_CLIENT_ID` is in `.env.local`
- Restart dev server after adding env vars

### "Invalid state" error
- OAuth state expired (10 min limit)
- Try connecting again

### "Token exchange failed"
- Verify `X_CLIENT_SECRET` is correct
- Check callback URL matches X Developer Portal exactly
- Make sure `NEXT_PUBLIC_APP_URL` is set correctly

### Can't see connected integration
- Check database: `SELECT * FROM user_integrations;`
- Verify RLS policies are enabled
- Check browser console for errors

---

## 🎯 Next Steps

1. ✅ Run the database migration
2. ✅ Test X connection locally
3. Add Meta integration (similar flow)
4. Add Instagram integration
5. Implement token refresh (X tokens expire)
6. Add API endpoints to post tweets
7. Add analytics dashboard

---

## 📚 Resources

- [X OAuth 2.0 Docs](https://developer.twitter.com/en/docs/authentication/oauth-2-0)
- [X API v2 Reference](https://developer.twitter.com/en/docs/api-reference-index)
- [Supabase RLS Guide](https://supabase.com/docs/guides/auth/row-level-security)

