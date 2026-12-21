const fs=require('fs'),pg=require('pg')
;(async()=>{const c=new pg.Client({host:'127.0.0.1',port:55789,user:'postgres',database:'postgres'});await c.connect();if((await c.query("select current_setting('rental.test_only',true) as test")).rows[0].test!=='yes')throw Error('Disposable test cluster required')
try{
await c.query("begin;create role anon;create role authenticated;create role service_role;create role supabase_auth_admin;create schema auth; create schema extensions;create schema storage;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth,storage to anon,authenticated;create table storage.objects(bucket_id text,name text,id uuid,metadata jsonb,owner_id text);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])")
for(let file of fs.readdirSync('supabase/migrations').sort()){console.log(file); await c.query(fs.readFileSync('supabase/migrations/'+file,'utf8'))}
await c.query("commit")
}finally{await c.end()}})().catch(e=>{console.error(e.message,e.position,e.where);process.exitCode=1})
