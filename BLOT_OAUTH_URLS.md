# Blot.dev OAuth Configuration - Quick Reference

Your domain: **blot.dev**

## 🔗 URLs to Configure

### Google Cloud Console - Authorized JavaScript Origins
Add these to your OAuth 2.0 Client ID configuration:

```
http://localhost:3000
https://blot.dev
https://your-supabase-project.supabase.co
```

### Google Cloud Console - Authorized Redirect URIs
Add these redirect URIs:

```
http://localhost:3000/auth/callback
https://blot.dev/auth/callback
https://your-supabase-project.supabase.co/auth/v1/callback
```

### Supabase Dashboard - Site URL
Set to:
```
https://blot.dev
```
(For local development, use: `http://localhost:3000`)

### Supabase Dashboard - Redirect URLs
Add these to the whitelist:

```
http://localhost:3000/auth/callback
https://blot.dev/auth/callback
```

## ✅ Quick Checklist

- [ ] Google Cloud Console: OAuth Client ID created
- [ ] Google Cloud Console: JavaScript origins added (3 URLs)
- [ ] Google Cloud Console: Redirect URIs added (3 URLs)
- [ ] Google Cloud Console: Client ID and Secret copied
- [ ] Supabase Dashboard: Site URL set to `https://blot.dev`
- [ ] Supabase Dashboard: Redirect URLs added (2 URLs)
- [ ] Supabase Dashboard: Google provider enabled with Client ID and Secret

## 🧪 Testing URLs

**Local Development:**
- Login/Signup: `http://localhost:3000/sign-in`
- Callback: `http://localhost:3000/auth/callback`

**Production:**
- Login/Signup: `https://blot.dev/sign-in`
- Callback: `https://blot.dev/auth/callback`

---

**Replace `your-supabase-project` with your actual Supabase project reference ID.**

