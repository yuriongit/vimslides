set lock_timeout = '5s';

begin;
create index on presentations (user_id);
commit;
