-- Create user_integrations table
create table if not exists public.user_integrations (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  platform text not null,
  platform_user_id text not null,
  platform_username text,
  access_token text not null,
  refresh_token text,
  token_expires_at timestamptz,
  scopes text[],
  connected_at timestamptz default now(),
  disconnected_at timestamptz,
  last_synced_at timestamptz,
  is_active boolean default true,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  
  unique(user_id, platform)
);

-- Create oauth_states table for CSRF protection
create table if not exists public.oauth_states (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  state text unique not null,
  platform text not null,
  code_verifier text,
  expires_at timestamptz not null,
  created_at timestamptz default now()
);

-- Enable Row Level Security
alter table public.user_integrations enable row level security;
alter table public.oauth_states enable row level security;

-- RLS Policies for user_integrations
create policy "Users can view own integrations"
  on public.user_integrations
  for select
  using (auth.uid() = user_id);

create policy "Users can insert own integrations"
  on public.user_integrations
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update own integrations"
  on public.user_integrations
  for update
  using (auth.uid() = user_id);

create policy "Users can delete own integrations"
  on public.user_integrations
  for delete
  using (auth.uid() = user_id);

-- RLS Policies for oauth_states
create policy "Users can manage own oauth states"
  on public.oauth_states
  for all
  using (auth.uid() = user_id);

-- Indexes for performance
create index if not exists idx_user_integrations_user_platform 
  on public.user_integrations(user_id, platform);
  
create index if not exists idx_user_integrations_is_active 
  on public.user_integrations(is_active);
  
create index if not exists idx_oauth_states_expires 
  on public.oauth_states(expires_at);

create index if not exists idx_oauth_states_state 
  on public.oauth_states(state);

-- Function to update updated_at timestamp
create or replace function public.handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Trigger to auto-update updated_at
create trigger handle_user_integrations_updated_at
  before update on public.user_integrations
  for each row
  execute function public.handle_updated_at();

