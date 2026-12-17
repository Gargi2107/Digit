begin;
alter table digit.orders
  add column status text not null default 'filled' check (status in ('pending','filled','failed')),
  add column lease_token uuid,
  add column ready_at timestamptz not null default now(),
  add column fill_id uuid;
create index orders_pending_ready on digit.orders (ready_at, id) where status = 'pending';
create index orders_pending_portfolio on digit.orders (portfolio_id, symbol) where status = 'pending';
commit;
