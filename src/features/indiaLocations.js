import { getCitiesOfState, getStatesOfCountry } from '@countrystatecity/countries-browser';
import localStates from '@countrystatecity/countries-browser/data/states/IN.json';

// The installed snapshot keeps location selection usable if the CDN is unavailable.
const localCities={
  AN:()=>import('@countrystatecity/countries-browser/data/cities/IN-AN.json'),
  AP:()=>import('@countrystatecity/countries-browser/data/cities/IN-AP.json'),
  AR:()=>import('@countrystatecity/countries-browser/data/cities/IN-AR.json'),
  AS:()=>import('@countrystatecity/countries-browser/data/cities/IN-AS.json'),
  BR:()=>import('@countrystatecity/countries-browser/data/cities/IN-BR.json'),
  CH:()=>import('@countrystatecity/countries-browser/data/cities/IN-CH.json'),
  CT:()=>import('@countrystatecity/countries-browser/data/cities/IN-CT.json'),
  DH:()=>import('@countrystatecity/countries-browser/data/cities/IN-DH.json'),
  DL:()=>import('@countrystatecity/countries-browser/data/cities/IN-DL.json'),
  GA:()=>import('@countrystatecity/countries-browser/data/cities/IN-GA.json'),
  GJ:()=>import('@countrystatecity/countries-browser/data/cities/IN-GJ.json'),
  HP:()=>import('@countrystatecity/countries-browser/data/cities/IN-HP.json'),
  HR:()=>import('@countrystatecity/countries-browser/data/cities/IN-HR.json'),
  JH:()=>import('@countrystatecity/countries-browser/data/cities/IN-JH.json'),
  JK:()=>import('@countrystatecity/countries-browser/data/cities/IN-JK.json'),
  KA:()=>import('@countrystatecity/countries-browser/data/cities/IN-KA.json'),
  KL:()=>import('@countrystatecity/countries-browser/data/cities/IN-KL.json'),
  LA:()=>import('@countrystatecity/countries-browser/data/cities/IN-LA.json'),
  LD:()=>import('@countrystatecity/countries-browser/data/cities/IN-LD.json'),
  MH:()=>import('@countrystatecity/countries-browser/data/cities/IN-MH.json'),
  ML:()=>import('@countrystatecity/countries-browser/data/cities/IN-ML.json'),
  MN:()=>import('@countrystatecity/countries-browser/data/cities/IN-MN.json'),
  MP:()=>import('@countrystatecity/countries-browser/data/cities/IN-MP.json'),
  MZ:()=>import('@countrystatecity/countries-browser/data/cities/IN-MZ.json'),
  NL:()=>import('@countrystatecity/countries-browser/data/cities/IN-NL.json'),
  OR:()=>import('@countrystatecity/countries-browser/data/cities/IN-OR.json'),
  PB:()=>import('@countrystatecity/countries-browser/data/cities/IN-PB.json'),
  PY:()=>import('@countrystatecity/countries-browser/data/cities/IN-PY.json'),
  RJ:()=>import('@countrystatecity/countries-browser/data/cities/IN-RJ.json'),
  SK:()=>import('@countrystatecity/countries-browser/data/cities/IN-SK.json'),
  TG:()=>import('@countrystatecity/countries-browser/data/cities/IN-TG.json'),
  TN:()=>import('@countrystatecity/countries-browser/data/cities/IN-TN.json'),
  TR:()=>import('@countrystatecity/countries-browser/data/cities/IN-TR.json'),
  UK:()=>import('@countrystatecity/countries-browser/data/cities/IN-UK.json'),
  UP:()=>import('@countrystatecity/countries-browser/data/cities/IN-UP.json'),
  WB:()=>import('@countrystatecity/countries-browser/data/cities/IN-WB.json'),
};

export async function indiaStates() {
  const states=await getStatesOfCountry('IN');
  return (states.length?states:localStates).slice().sort((a,b)=>a.name.localeCompare(b.name));
}

export async function indiaCities(stateCode) {
  const cities=await getCitiesOfState('IN',stateCode);
  const fallback=!cities.length && localCities[stateCode] ? (await localCities[stateCode]()).default : cities;
  return [...new Set(fallback.map(city=>city.name))].sort((a,b)=>a.localeCompare(b));
}
