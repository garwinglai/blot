"use client";

import AdminTopBar from "./AdminTopBar";
import AdminSidebar from "./AdminSidebar";

export default function AdminShell({ user, children }) {
  return (
    <>
      <AdminTopBar email={user.email} />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex items-start pl-4 py-4 shrink-0">
          <AdminSidebar />
        </div>
        <main className="flex-1 min-h-0 overflow-y-auto p-4">{children}</main>
      </div>
    </>
  );
}
