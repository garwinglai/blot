# OAuth Popup Integration System

## 🎯 Overview

A **reusable OAuth popup system** that works for any platform (X, Meta, Instagram, TikTok, etc.).

### ✨ Features
- ✅ Popup window (no full-page redirect)
- ✅ Auto-closes after success
- ✅ Reusable for all platforms
- ✅ Secure (CSRF protection, PKCE)
- ✅ Beautiful success/error UI
- ✅ Parent window gets notified
- ✅ Auto-reloads integrations

---

## 🏗️ Architecture

```
User clicks "Connect X"
  ↓
openOAuthPopup('x', callbacks)
  ↓
Opens popup → /api/integrations/x/authorize
  ↓
Redirects to X OAuth
  ↓
User authorizes
  ↓
X redirects → /api/integrations/x/callback
  ↓
Saves to database
  ↓
Redirects → /integrations/callback-success?platform=x
  ↓
Success page sends message to parent window
  ↓
Parent window receives message → onSuccess callback
  ↓
Popup auto-closes
  ↓
Integrations list refreshes
  ↓
Success message shows ✅
```

---

## 📂 Files Structure

```
src/
├── utils/
│   └── oauth-popup.js                    ← Reusable popup utility
├── app/
│   ├── (app)/(backdash)/
│   │   └── integrations/
│   │       ├── page.jsx                  ← Main integrations page
│   │       └── callback-success/
│   │           └── page.jsx              ← Success page (closes popup)
│   └── api/
│       └── integrations/
│           ├── x/
│           │   ├── authorize/route.js    ← Start X OAuth
│           │   └── callback/route.js     ← Handle X callback
│           ├── meta/
│           │   ├── authorize/route.js    ← Start Meta OAuth
│           │   └── callback/route.js     ← Handle Meta callback
│           └── instagram/
│               ├── authorize/route.js    ← Start Instagram OAuth
│               └── callback/route.js     ← Handle Instagram callback
```

---

## 🔧 How to Use

### **In Your Frontend:**

```javascript
import { openOAuthPopup } from "@/utils/oauth-popup";

// Connect to any platform
const handleConnect = (platform) => {
  openOAuthPopup(platform, {
    onSuccess: (data) => {
      console.log('Connected!', data.platform);
      // Reload integrations, show success message
    },
    onError: (data) => {
      console.error('Failed!', data.error);
      // Show error message
    },
    onClose: () => {
      console.log('Popup closed');
    }
  });
};

// Examples:
handleConnect('x');           // Connect to X
handleConnect('meta');        // Connect to Meta
handleConnect('instagram');   // Connect to Instagram
handleConnect('tiktok');      // Connect to TikTok (when ready)
```

### **No Platform-Specific Code Needed!**

The same function works for **ALL** platforms because:
- Routes are dynamic: `/api/integrations/${platform}/authorize`
- Callback is generic: `/integrations/callback-success?platform=${platform}`
- Popup utility is platform-agnostic

---

## 🎨 Success Page Communication

The callback-success page uses **postMessage API** to communicate with parent:

```javascript
// Success message sent to parent window
window.opener?.postMessage({
  type: 'oauth-callback',
  success: true,
  platform: 'x'
}, window.location.origin);

// Error message
window.opener?.postMessage({
  type: 'oauth-callback',
  success: false,
  platform: 'x',
  error: 'invalid_state'
}, window.location.origin);
```

---

## 🔒 Security Features

### **1. CSRF Protection (State Token)**
- Random UUID generated for each OAuth attempt
- Stored in `oauth_states` table
- Verified on callback
- Expires in 10 minutes

### **2. PKCE (for X/Twitter)**
- Code verifier and challenge
- Prevents authorization code interception
- Required by X OAuth 2.0

### **3. Origin Validation**
- postMessage only accepted from same origin
- Prevents malicious messages

### **4. Row Level Security**
- Users can only access their own integrations
- Supabase RLS policies enforce this

---

## 📊 Database Schema

### **user_integrations**
```sql
- id: uuid
- user_id: uuid (FK to auth.users)
- platform: text (x, meta, instagram)
- platform_user_id: text (user's ID on that platform)
- platform_username: text (e.g., @johndoe)
- access_token: text (to call platform APIs)
- refresh_token: text (to get new access tokens)
- token_expires_at: timestamptz
- is_active: boolean (true = connected)
- metadata: jsonb (extra data like profile pic)
```

### **oauth_states** (temporary)
```sql
- id: uuid
- user_id: uuid
- state: text (random UUID)
- platform: text
- code_verifier: text (for PKCE)
- expires_at: timestamptz (10 min)
```

---

## 🚀 Testing

### **1. Test Popup**
```javascript
// In browser console
openOAuthPopup('x', {
  onSuccess: (d) => console.log('Success!', d),
  onError: (d) => console.log('Error!', d)
});
```

### **2. Check Database**
```sql
-- See connected integrations
SELECT * FROM user_integrations WHERE is_active = true;

-- Check for stuck oauth states (should auto-expire)
SELECT * FROM oauth_states WHERE expires_at < now();
```

### **3. Test Disconnect**
- Click "Disconnect" button
- Should set `is_active = false` (soft delete)
- UI updates immediately

---

## 🎯 Environment Variables Needed

### **Development (.env.local)**
```bash
# X (Twitter)
X_CLIENT_ID=...
X_CLIENT_SECRET=...

# Meta (Facebook)
META_APP_ID=...
META_APP_SECRET=...

# App URL (important!)
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### **Production (Vercel)**
Same variables, but:
```bash
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
```

---

## 💡 Benefits Over Full-Page Redirect

### **Old Way (Full Redirect):**
- ❌ User leaves page
- ❌ Loses scroll position
- ❌ Feels jarring
- ❌ Can't use app while connecting

### **New Way (Popup):**
- ✅ User stays on page
- ✅ Can close popup anytime
- ✅ Smooth experience
- ✅ Professional UX
- ✅ Modern web app feel

---

## 🔮 Future Enhancements

1. **Token Refresh**: Auto-refresh expired tokens
2. **Webhooks**: Real-time platform updates
3. **Scopes Management**: Let users choose permissions
4. **Multi-Account**: Connect multiple accounts per platform
5. **Analytics**: Track OAuth success rates
6. **Retry Logic**: Auto-retry failed connections

---

## 📚 Resources

- **OAuth 2.0 RFC**: https://oauth.net/2/
- **PKCE RFC**: https://oauth.net/2/pkce/
- **postMessage API**: https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage
- **Supabase RLS**: https://supabase.com/docs/guides/auth/row-level-security

---

**Built with ❤️ for Lumi AI**

