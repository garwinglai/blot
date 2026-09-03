/**
 * Saved sweep lists.
 *   POST   { name }            — create
 *   PATCH  { listId, name }    — rename
 *   DELETE ?listId=            — remove the list and its membership ONLY; the
 *                                businesses and their outreach history survive.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { createList, renameList, deleteList } from "@/lib/admin/prospects/listStore";

async function guard() {
  const { error, status } = await requireAdmin();
  return error ? NextResponse.json({ error }, { status }) : null;
}

export async function POST(request) {
  const denied = await guard(); if (denied) return denied;
  try {
    const { name } = await request.json().catch(() => ({}));
    return NextResponse.json({ list: await createList(name) });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Create failed" }, { status: 500 });
  }
}

export async function PATCH(request) {
  const denied = await guard(); if (denied) return denied;
  try {
    const { listId, name } = await request.json();
    if (!listId) return NextResponse.json({ error: "listId required" }, { status: 400 });
    await renameList(listId, name);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Rename failed" }, { status: 500 });
  }
}

export async function DELETE(request) {
  const denied = await guard(); if (denied) return denied;
  try {
    const listId = request.nextUrl.searchParams.get("listId");
    if (!listId) return NextResponse.json({ error: "listId required" }, { status: 400 });
    await deleteList(listId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Delete failed" }, { status: 500 });
  }
}
