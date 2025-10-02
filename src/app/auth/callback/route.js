const { createClient } = require("../../../utils/supabase/server");
const { NextResponse } = require("next/server");

async function GET(request) {
  console.log("🔗 Auth callback route accessed");
  
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  console.log("📋 Callback parameters:", {
    code: code ? "present" : "missing",
    next,
    origin,
    fullUrl: request.url
  });

  if (code) {
    console.log("✅ Authorization code found, exchanging for session");
    
    try {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      
      if (!error) {
        console.log("🎉 Session exchange successful:", {
          user: data.user ? data.user.id : "no user",
          session: data.session ? "session created" : "no session"
        });
        
        const forwardedHost = request.headers.get("x-forwarded-host");
        const isLocalEnv = process.env.NODE_ENV === "development";
        
        console.log("🌍 Environment check:", {
          isLocalEnv,
          forwardedHost,
          nodeEnv: process.env.NODE_ENV
        });
        
        let redirectUrl;
        if (isLocalEnv) {
          redirectUrl = `${origin}${next}`;
        } else if (forwardedHost) {
          redirectUrl = `https://${forwardedHost}${next}`;
        } else {
          redirectUrl = `${origin}${next}`;
        }
        
        console.log("🔄 Redirecting to:", redirectUrl);
        return NextResponse.redirect(redirectUrl);
      } else {
        console.error("❌ Session exchange failed:", {
          error: error.message,
          status: error.status
        });
      }
    } catch (err) {
      console.error("💥 Unexpected error during session exchange:", err);
    }
  } else {
    console.log("⚠️ No authorization code provided");
  }

  // Return the user to an error page with instructions
  console.log("🚫 Redirecting to error page:", `${origin}/auth/auth-code-error`);
  return NextResponse.redirect(`${origin}/auth/auth-code-error`);
}

module.exports = { GET };
