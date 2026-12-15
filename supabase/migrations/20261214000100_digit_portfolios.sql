begin;

create schema if not exists digit;
revoke all on schema digit from public;

create table digit.portfolios (
  id bigint generated always as identity primary key,
  firebase_uid text not null,
  mode text not null check (mode in ('market', 'sample')),
  cash bigint not null default 100000000 check (cash >= 0),
  unique (firebase_uid, mode)
);

create table digit.holdings (
  portfolio_id bigint not null references digit.portfolios(id),
  symbol text not null,
  quantity bigint not null check (quantity > 0),
  cost bigint not null check (cost >= 0),
  primary key (portfolio_id, symbol)
);

create table digit.orders (
  id uuid primary key,
  portfolio_id bigint not null references digit.portfolios(id),
  request_id uuid not null,
  symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  quantity bigint not null check (quantity > 0),
  price bigint not null check (price > 0),
  total bigint not null check (total > 0),
  realized bigint,
  time bigint not null,
  quote_time bigint not null,
  unique (portfolio_id, request_id)
);

create index orders_portfolio_time on digit.orders (portfolio_id, time desc, id);

commit;
