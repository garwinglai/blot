-- Rename indexes from conversations to campaigns
-- Run this in Supabase SQL Editor

-- Rename campaigns table indexes
ALTER INDEX conversations_pkey RENAME TO campaigns_pkey;
ALTER INDEX idx_conversations_updated_at RENAME TO idx_campaigns_updated_at;
ALTER INDEX idx_conversations_user_id RENAME TO idx_campaigns_user_id;

-- Rename messages table indexes
ALTER INDEX idx_messages_conversation_created RENAME TO idx_messages_campaign_created;
ALTER INDEX idx_messages_conversation_id RENAME TO idx_messages_campaign_id;

-- Verify the changes
SELECT indexname 
FROM pg_indexes 
WHERE tablename IN ('campaigns', 'messages')
AND (indexname LIKE '%conversation%' OR indexname LIKE '%campaign%')
ORDER BY indexname;

