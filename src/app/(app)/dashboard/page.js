import { requireAuth } from "@/lib/auth";

export default async function DashboardPage() {
  // This will automatically redirect to sign-in if user is not authenticated
  const user = await requireAuth();

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-4">Dashboard</h1>
      <div className="bg-white p-4 rounded-lg shadow">
        <h2 className="text-lg font-semibold mb-2">Welcome back!</h2>
        <p className="text-gray-600">Email: {user.email}</p>
        <p className="text-gray-600">User ID: {user.id}</p>
        <p className="text-gray-600">
          Last Sign In: {new Date(user.last_sign_in_at).toLocaleDateString()}
        </p>
      </div>
    </div>
  );
}
