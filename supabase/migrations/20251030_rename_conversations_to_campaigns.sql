-- Rename conversations table to campaigns
-- This migration renames the conversations table and updates all related objects

-- Step 1: Rename the table
ALTER TABLE conversations RENAME TO campaigns;

-- Step 2: Rename the trigger
DROP TRIGGER IF EXISTS update_conversations_updated_at ON campaigns;
CREATE TRIGGER update_campaigns_updated_at 
  BEFORE UPDATE ON campaigns 
  FOR EACH ROW 
  EXECUTE FUNCTION update_updated_at_column();

-- Step 3: Drop old policies
DROP POLICY IF EXISTS "Users can view their own conversations" ON campaigns;
DROP POLICY IF EXISTS "Users can create their own conversations" ON campaigns;
DROP POLICY IF EXISTS "Users can update their own conversations" ON campaigns;
DROP POLICY IF EXISTS "Users can delete their own conversations" ON campaigns;

-- Step 4: Create new policies with updated names
CREATE POLICY "Users can view their own campaigns" ON campaigns
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own campaigns" ON campaigns
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own campaigns" ON campaigns
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own campaigns" ON campaigns
  FOR DELETE USING (auth.uid() = user_id);

-- Step 5: Rename indexes
ALTER INDEX idx_conversations_user_id RENAME TO idx_campaigns_user_id;
ALTER INDEX idx_conversations_updated_at RENAME TO idx_campaigns_updated_at;

-- Step 6: Rename column in messages table
ALTER TABLE messages RENAME COLUMN conversation_id TO campaign_id;

-- Step 7: Rename index for messages
ALTER INDEX idx_messages_conversation_id RENAME TO idx_messages_campaign_id;
ALTER INDEX idx_messages_conversation_created RENAME TO idx_messages_campaign_created;

-- Step 8: Update RLS policies for messages table
DROP POLICY IF EXISTS "Users can view messages in their conversations" ON messages;
DROP POLICY IF EXISTS "Users can create messages in their conversations" ON messages;
DROP POLICY IF EXISTS "Users can update messages in their conversations" ON messages;
DROP POLICY IF EXISTS "Users can delete messages in their conversations" ON messages;

CREATE POLICY "Users can view messages in their campaigns" ON messages
  FOR SELECT USING (
    campaign_id IN (
      SELECT id FROM campaigns WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create messages in their campaigns" ON messages
  FOR INSERT WITH CHECK (
    campaign_id IN (
      SELECT id FROM campaigns WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update messages in their campaigns" ON messages
  FOR UPDATE USING (
    campaign_id IN (
      SELECT id FROM campaigns WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete messages in their campaigns" ON messages
  FOR DELETE USING (
    campaign_id IN (
      SELECT id FROM campaigns WHERE user_id = auth.uid()
    )
  );

-- Step 9: Update real-time publication
ALTER PUBLICATION supabase_realtime DROP TABLE IF EXISTS conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE campaigns;

-- Note: The foreign key constraint will be automatically updated with the column rename
-- Constraint: messages.campaign_id REFERENCES campaigns(id) ON DELETE CASCADE

