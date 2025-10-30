# Migration Guide

## Renaming Conversations to Campaigns

### Migration File
`20251030_rename_conversations_to_campaigns.sql`

### What Changed

| Before | After |
|--------|-------|
| `conversations` table | `campaigns` table |
| `messages.conversation_id` | `messages.campaign_id` |
| All related policies, indexes, and triggers updated |

### How to Apply This Migration

#### Option 1: Using Supabase CLI (Recommended)

```bash
# Make sure you're logged in to Supabase
supabase login

# Link your project (if not already linked)
supabase link --project-ref your-project-ref

# Apply the migration
supabase db push
```

#### Option 2: Using Supabase Dashboard

1. Go to your Supabase project dashboard
2. Navigate to **SQL Editor**
3. Open the migration file: `supabase/migrations/20251030_rename_conversations_to_campaigns.sql`
4. Copy the entire contents
5. Paste into SQL Editor
6. Click **Run**

#### Option 3: Using Local Development

```bash
# Start local Supabase
supabase start

# The migration will be automatically applied
```

### After Migration

Update your application code to use the new table and column names:

**Before:**
```javascript
// Old code
await supabase.from('conversations').select('*');
await supabase.from('messages').insert({
  conversation_id: id,
  content: message
});
```

**After:**
```javascript
// New code
await supabase.from('campaigns').select('*');
await supabase.from('messages').insert({
  campaign_id: id,
  content: message
});
```

### Rollback (If Needed)

If you need to rollback this migration, you can run:

```sql
-- Reverse the migration
ALTER TABLE campaigns RENAME TO conversations;
ALTER TABLE messages RENAME COLUMN campaign_id TO conversation_id;
-- (And reverse all other changes)
```

### Testing

After applying the migration, test:

1. ✅ Create a new campaign
2. ✅ Add messages to a campaign
3. ✅ Query campaigns by user
4. ✅ Delete a campaign (verify cascade delete of messages)
5. ✅ Check RLS policies work correctly

### Notes

- ⚠️ If you have existing data in `conversations` table, it will be preserved
- ⚠️ All foreign key relationships are maintained
- ⚠️ RLS policies are updated to use the new table name
- ✅ No data loss during this migration

