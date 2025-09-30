import { requireAuth } from "../../lib/auth";
import { createClient } from "../../utils/supabase/server";

export default async function Dashboard() {
  // First line of defense - require authentication
  const user = await requireAuth();
  
  // Fetch user-specific data
  const supabase = await createClient();
  const { data: testData, error } = await supabase
    .from("Test Table")
    .select("*");
  
  return (
    <div className="min-h-screen p-8">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h1 className="text-3xl font-bold mb-4">Dashboard</h1>
          <p className="text-gray-600">
            Welcome back, <strong>{user.email}</strong>!
          </p>
        </div>

        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-2xl font-semibold mb-4">Your Data</h2>
          
          {error && (
            <div className="p-4 bg-red-100 text-red-700 rounded mb-4">
              Error loading data: {error.message}
            </div>
          )}
          
          {testData && testData.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full border border-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    {Object.keys(testData[0]).map((key) => (
                      <th
                        key={key}
                        className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b"
                      >
                        {key}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {testData.map((row, index) => (
                    <tr key={index} className="hover:bg-gray-50">
                      {Object.values(row).map((value, cellIndex) => (
                        <td
                          key={cellIndex}
                          className="px-6 py-4 whitespace-nowrap text-sm text-gray-900"
                        >
                          {String(value)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-gray-500">No data available</p>
          )}
        </div>

        <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
          <p className="text-sm text-blue-800">
            <strong>🔒 Protected Route:</strong> This page is only accessible to authenticated users.
            It&apos;s protected by both middleware and the <code className="bg-blue-100 px-2 py-1 rounded">requireAuth()</code> helper.
          </p>
        </div>
      </div>
    </div>
  );
}
