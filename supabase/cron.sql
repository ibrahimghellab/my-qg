-- Mon QG : appelle la fonction d'envoi des notifications chaque minute.
-- Avant de lancer ce script dans le SQL Editor, remplace :
--   VOTRE-PROJET  par l'identifiant de ton projet (dans l'URL : https://VOTRE-PROJET.supabase.co)
--   VOTRE-SECRET  par la même valeur que le secret CRON_SECRET de la fonction
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('mon-qg-notifications')
where exists (select 1 from cron.job where jobname = 'mon-qg-notifications');

select cron.schedule(
  'mon-qg-notifications',
  '* * * * *',
  $$
  select net.http_post(
    url     := 'https://VOTRE-PROJET.supabase.co/functions/v1/send-notifications',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'VOTRE-SECRET'),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- Pour vérifier : select * from cron.job_run_details order by start_time desc limit 5;

-- Complétude (fonction completude-watch) : offres, élèves, heures et paie, toutes les 5 min.
-- La fonction ne fait rien entre 20 h et 8 h (heure de Paris). Même secret que ci-dessus.
select cron.unschedule('completude-offres') where exists (select 1 from cron.job where jobname = 'completude-offres');
select cron.schedule('completude-offres', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://VOTRE-PROJET.supabase.co/functions/v1/completude-watch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'VOTRE-SECRET'),
    body := '{}'::jsonb, timeout_milliseconds := 45000);
$$);
