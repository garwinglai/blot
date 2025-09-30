# Lumi AI

A Next.js application with Supabase authentication.

## Features

- ✅ Email/Password Authentication
- ✅ Google OAuth Integration
- ✅ Password Reset Flow
- ✅ Protected Routes with Middleware
- ✅ Server-Side Authentication
- ✅ Email Verification

## Getting Started

### Prerequisites

- Node.js 18+ installed
- Supabase account and project

### Installation

1. Clone the repository:
```bash
git clone https://github.com/garwinglai/lumi-ai.git
cd lumi-ai
```

2. Install dependencies:
```bash
npm install
```

3. Create `.env.local` file:
```bash
cp .env.example .env.local
```

4. Add your Supabase credentials to `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

5. Run the development server:
```bash
npm run dev
```

6. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Authentication

### Protected Routes

Protected routes are defined in `middleware.js`. Add your protected routes to the `PROTECTED_ROUTES` array:

```javascript
const PROTECTED_ROUTES = [
  "/dashboard",
  "/profile",
  "/settings",
  // Add more here
];
```

### Using the Auth Helper

For server components, use the `requireAuth()` helper from `lib/auth.js`:

```javascript
import { requireAuth } from "../../lib/auth";

export default async function ProtectedPage() {
  const user = await requireAuth(); // Redirects to /sign-in if not authenticated
  
  return <div>Welcome {user.email}</div>;
}
```

### Available Auth Helpers

- `requireAuth()` - Require authentication, redirect if not logged in
- `getCurrentUser()` - Get current user without requiring auth
- `requireRole(roles)` - Require specific role(s)
- `isAuthenticated()` - Check if user is authenticated (boolean)
- `redirectIfAuthenticated(path)` - Redirect authenticated users (for auth pages)

## Project Structure

```
src/
├── app/
│   ├── (auth)/           # Auth route group
│   │   ├── sign-in/      # Sign in page
│   │   ├── sign-up/      # Sign up page
│   │   ├── forgot-password/
│   │   └── reset-password/
│   ├── dashboard/        # Protected dashboard
│   ├── profile/          # Protected profile page
│   └── page.js           # Home page
├── lib/
│   └── auth.js           # Reusable auth helpers
└── utils/
    └── supabase/
        ├── client.js     # Client-side Supabase
        ├── server.js     # Server-side Supabase
        └── middleware.js # Middleware helper
```

## Deployment

This app is configured for deployment on Vercel:

1. Push to GitHub
2. Import project in Vercel
3. Add environment variables
4. Deploy

## Environment Variables

- `NEXT_PUBLIC_SUPABASE_URL` - Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Your Supabase anonymous key

## License

MIT