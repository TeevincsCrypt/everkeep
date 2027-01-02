-- Stocks can be bought with the investing reserve as well as with spare change.
alter table investments add column source text not null default 'change' check (source in ('change','investment'));
