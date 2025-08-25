// JOBZIO — Dual Proxy: France Travail (OAuth2) + Adzuna (app_id/app_key)
import express from 'express';
import fetch from 'node-fetch';
import dotenv from 'dotenv';
import cors from 'cors';
dotenv.config();

const app = express();
app.use(express.json());
app.use(cors());

// France Travail config
const AUTH_URL = process.env.AUTH_URL || 'https://api.emploi-store.fr/partenaire/oauth2/access_token?realm=/partenaire';
const API_BASE = process.env.API_BASE || 'https://api.emploi-store.fr/partenaire/offresdemploi/v2';
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const SCOPE = process.env.SCOPE || 'api_offresdemploiv2';

let token = null;
let tokenExpiry = 0;
async function getToken(){
  const now = Date.now();
  if(token && now < tokenExpiry - 60000) return token;
  if(!CLIENT_ID || !CLIENT_SECRET) throw new Error('Missing CLIENT_ID/CLIENT_SECRET');
  const body = new URLSearchParams();
  body.append('grant_type','client_credentials');
  body.append('client_id', CLIENT_ID);
  body.append('client_secret', CLIENT_SECRET);
  body.append('scope', SCOPE);
  const res = await fetch(AUTH_URL, { method:'POST', body, headers:{'Content-Type':'application/x-www-form-urlencoded'} });
  if(!res.ok){ const txt = await res.text(); throw new Error('Auth failed '+res.status+' '+txt); }
  const js = await res.json();
  token = js.access_token;
  tokenExpiry = Date.now() + (js.expires_in || 3600)*1000;
  return token;
}

// Adzuna config
const ADZUNA_APP_ID  = process.env.ADZUNA_APP_ID  || '';
const ADZUNA_APP_KEY = process.env.ADZUNA_APP_KEY || '';
const ADZUNA_COUNTRY = process.env.ADZUNA_COUNTRY || 'fr';

app.get('/health', (req,res)=>res.json({ok:true}));

// FT proxy
app.get('/api/ft/offres/search', async (req, res) => {
  try{
    const t = await getToken();
    const url = new URL(API_BASE + '/offres/search');
    for(const [k,v] of Object.entries(req.query)) url.searchParams.set(k,v);
    const r = await fetch(url, { headers: { 'Authorization': 'Bearer '+t, 'Accept':'application/json' } });
    const txt = await r.text();
    res.status(r.status).type('application/json').send(txt);
  }catch(e){
    res.status(500).json({error: String(e)});
  }
});

// Adzuna proxy
app.get('/api/adzuna/search', async (req, res) => {
  try{
    if(!ADZUNA_APP_ID || !ADZUNA_APP_KEY){
      return res.status(400).json({error:"Missing ADZUNA_APP_ID / ADZUNA_APP_KEY"});
    }
    const page = req.query.page || '1';
    const what = req.query.what || req.query.q || '';
    const where = req.query.where || req.query.departement || '';
    const url = new URL(`https://api.adzuna.com/v1/api/jobs/${ADZUNA_COUNTRY}/search/${page}`);
    url.searchParams.set('app_id', ADZUNA_APP_ID);
    url.searchParams.set('app_key', ADZUNA_APP_KEY);
    if(what) url.searchParams.set('what', what);
    if(where) url.searchParams.set('where', where);
    url.searchParams.set('results_per_page', req.query.results_per_page || '25');
    const r = await fetch(url.toString(), { headers: { 'Accept':'application/json' } });
    const js = await r.json();
    res.status(r.status).json(js);
  }catch(e){
    res.status(500).json({error: String(e)});
  }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, ()=>console.log('JOBZIO dual proxy running on '+PORT));
