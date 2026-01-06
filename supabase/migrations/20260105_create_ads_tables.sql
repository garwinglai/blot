-- Generated Ads table
CREATE TABLE generated_ads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT,
  original_prompt TEXT NOT NULL,
  enhanced_prompt TEXT,
  image_url TEXT,
  image_width INTEGER,
  image_height INTEGER,
  storage_path TEXT,
  status TEXT NOT NULL DEFAULT 'generating'
    CHECK (status IN ('generating', 'generated', 'decomposed', 'editing', 'exported', 'failed')),
  fal_request_id TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ad Layers table
CREATE TABLE ad_layers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id UUID NOT NULL REFERENCES generated_ads(id) ON DELETE CASCADE,
  layer_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT 'Layer',
  image_url TEXT NOT NULL,
  storage_path TEXT,
  is_visible BOOLEAN DEFAULT true,
  opacity REAL DEFAULT 1.0 CHECK (opacity >= 0 AND opacity <= 1),
  transform JSONB DEFAULT '{"x":0,"y":0,"width":100,"height":100,"rotation":0,"scaleX":1,"scaleY":1}'::jsonb,
  layer_type TEXT DEFAULT 'image' CHECK (layer_type IN ('image', 'background', 'foreground', 'text')),
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_generated_ads_user ON generated_ads(user_id, created_at DESC);
CREATE INDEX idx_generated_ads_status ON generated_ads(status);
CREATE INDEX idx_ad_layers_ad ON ad_layers(ad_id, layer_order);

-- Enable Row Level Security
ALTER TABLE generated_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_layers ENABLE ROW LEVEL SECURITY;

-- RLS Policies for generated_ads
CREATE POLICY "Users can view their own ads"
  ON generated_ads FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own ads"
  ON generated_ads FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own ads"
  ON generated_ads FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own ads"
  ON generated_ads FOR DELETE
  USING (auth.uid() = user_id);

-- RLS Policies for ad_layers (inherit from parent ad)
CREATE POLICY "Users can view layers of their ads"
  ON ad_layers FOR SELECT
  USING (ad_id IN (SELECT id FROM generated_ads WHERE user_id = auth.uid()));

CREATE POLICY "Users can create layers for their ads"
  ON ad_layers FOR INSERT
  WITH CHECK (ad_id IN (SELECT id FROM generated_ads WHERE user_id = auth.uid()));

CREATE POLICY "Users can update layers of their ads"
  ON ad_layers FOR UPDATE
  USING (ad_id IN (SELECT id FROM generated_ads WHERE user_id = auth.uid()));

CREATE POLICY "Users can delete layers of their ads"
  ON ad_layers FOR DELETE
  USING (ad_id IN (SELECT id FROM generated_ads WHERE user_id = auth.uid()));

-- Updated_at trigger function (if not exists)
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers for updated_at
CREATE TRIGGER update_generated_ads_updated_at
  BEFORE UPDATE ON generated_ads
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_ad_layers_updated_at
  BEFORE UPDATE ON ad_layers
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
