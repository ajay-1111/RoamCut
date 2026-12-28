-- RoamCut. Author: Ajay Reddy Gopu
-- People can tell support about a film we made. A new value needs its own migration.
alter type public.incident_category add value if not exists 'FILM' before 'OTHER';
