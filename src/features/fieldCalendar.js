import { businessDateKey } from '../core/businessTime.js';

export const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const weeks = ['1–7','8–14','15–21','22–end'];
export const titles = { travel: 'ASM Travel', visibility: 'Store Visibility' };
export const channels = ['MT', 'GT', 'Ecom'];
export const zones = ['WEST01', 'SOUTH02', 'EAST03', 'NORTH04', 'REST OF WEST07', 'REST OF EAST10', 'REST OF SOUTH12', 'REST OF NORTH13'];

export function trackerScope(tracker, query) {
  const params = new URLSearchParams(query);
  const channel = params.get('channel');
  const zone = params.get('zone');
  return {
    ...(tracker === 'visibility' && {
      channel: channels.includes(channel) || channel === 'Unassigned' ? channel : '',
    }),
    zone: zones.includes(zone) || zone === 'Unassigned' ? zone : '',
  };
}

export function trackerLink(tracker, {channel, zone} = {}) {
  const params = new URLSearchParams();
  if (tracker === 'visibility' && channel) params.set('channel', channel);
  if (zone) params.set('zone', zone);
  return '#' + tracker + (params.size ? '?' + params : '');
}
export const statuses = {
  travel: ['Planned','Completed','Cancelled'],
  visibility: ['Planned','Live','Completed','Not executed'],
};
export const pad = n => String(n).padStart(2,'0');
export function displayMonthCount(start,end) {
  return (Number(end.slice(0,4))-Number(start.slice(0,4)))*12+Number(end.slice(5,7))-Number(start.slice(5,7))+1;
}
export function displayPeriod(startMonth,duration) {
  const [year,month]=startMonth.split('-').map(Number);
  const last=new Date(Date.UTC(year,month-1+duration,0));
  const end=last.getUTCFullYear()>9999?'9999-12-31':last.toISOString().slice(0,10);
  return {start:startMonth+'-01',end};
}
export function monthRows(rows,year,month) {
  if (!month) return rows;
  const key=year+'-'+pad(month);
  return rows.filter(row=>row.start.slice(0,7)<=key && row.end.slice(0,7)>=key);
}

export function monthDays(year,month) {
  const offset=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
  const last=new Date(Date.UTC(year,month,0)).getUTCDate();
  return Array.from({length:Math.ceil((offset+last)/7)*7},(_,i)=>{
    const day=i-offset+1;
    return day<1 || day>last ? null : year+'-'+pad(month)+'-'+pad(day);
  });
}
export const tone = status => status === 'Planned' ? 'ft-gold' : ['Cancelled','Not executed'].includes(status) ? 'ft-red' : 'ft-green';
export const dayLabel = date => Number(date.slice(8)) + ' ' + months[Number(date.slice(5,7))-1];
export function dates({start,end}) {
  if (start === end) return dayLabel(start);
  if (start.slice(0,4) !== end.slice(0,4)) return dayLabel(start)+' '+start.slice(0,4)+' – '+dayLabel(end)+' '+end.slice(0,4);
  return (start.slice(0,7) === end.slice(0,7) ? Number(start.slice(8)) : dayLabel(start))+'–'+dayLabel(end);
}
export function calendar(year, rows) {
  return weeks.map((_,w) => months.map((_,m) => {
    const prefix = year+'-'+pad(m+1)+'-';
    const first = prefix+pad(1+w*7);
    const last = prefix+pad(w===3 ? new Date(Date.UTC(year,m+1,0)).getUTCDate() : (w+1)*7);
    return { first,last,entries: rows.filter(row => row.start<=last && row.end>=first) };
  }));
}

export const asmKey = row => row.asmId ? 'id:'+row.asmId : 'name:'+row.asmName;
export const filterRows = (rows,filters) => rows.filter(row =>
  Object.entries(filters).every(([key,value]) => {
    if (!value) return true;
    if (key === 'asm') return asmKey(row) === value;
    if ((key === 'zone' || key === 'channel') && value === 'Unassigned') return !row[key];
    return row[key] === value;
  }));

const demoOutlets = [
  { asmName: 'Rajesh', city: 'Mumbai', store: 'Nature’s Basket', location: 'Bandra', brand: 'Barilla', displayType: 'Gondola', purpose: 'Check pasta shelf placement and close the January replenishment plan.' },
  { asmName: 'Amit', city: 'Delhi', store: 'Food Square', location: 'South Extension', brand: 'Twinings', displayType: 'Window', purpose: 'Review the tea display with the store manager and train the sampling team.' },
  { asmName: 'Rajesh', city: 'Pune', store: 'Dorabjee’s', location: 'Camp', brand: 'Loacker', displayType: 'FSU', purpose: 'Audit wafer stock and agree on a weekend refill schedule.' },
  { asmName: 'Meera', city: 'Bengaluru', store: 'Freshpik', location: 'Indiranagar', brand: 'Loacker', displayType: 'Gondola', purpose: 'Verify display placement, price tags and reorder levels for the wafer range.' },
  { asmName: 'Rajesh', city: 'Surat', store: 'Fresh Market', location: 'Adajan', brand: 'Barilla', displayType: 'One-way', purpose: 'Review distributor fill rates and confirm delivery for the pasta promotion.' },
  { asmName: 'Rakesh', city: 'Kolkata', store: 'City Grocer', location: 'Salt Lake', brand: 'Twinings', displayType: 'FSU', purpose: 'Check tea assortment gaps and coach the team on the in-store tasting.' },
  { asmName: 'Meera', city: 'Chennai', store: 'Daily Mart', location: 'Adyar', brand: 'Barilla', displayType: 'Gondola', purpose: 'Measure shelf space and confirm the pasta display layout with the outlet.' },
  { asmName: 'Rajesh', city: 'Panaji', store: 'Orchard Foods', location: 'Panjim Market', brand: 'Loacker', displayType: 'Window', purpose: 'Check seasonal gift pack availability and confirm festival display space.' },
];

// Online sample photos from https://unsplash.com/s/photos/supermarket-shelves
const demoPhotos = [
  'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1760776140488-32fcfab4066a?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1759167632930-298bca6b4268?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1670684684445-a4504dca0bbc?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1601600576337-c1d8a0d1373c?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1515706886582-54c73c5eaf41?w=640&fit=max&q=75',
  'https://images.unsplash.com/photo-1765850909380-2bdfc1c33422?w=640&fit=max&q=75',
];
const tripDays = [2, 5, 9, 12, 16, 19, 23, 26];
const demoZones = ['WEST01', 'NORTH04', 'REST OF WEST07', 'SOUTH02', 'REST OF WEST07', 'EAST03', 'REST OF SOUTH12', 'REST OF WEST07'];

export function examples(tracker, year, today = businessDateKey()) {
  const travel = tracker === 'travel';
  const count = travel ? tripDays.length : 4;
  return months.flatMap((_, month) => {
    const monthKey = year + '-' + pad(month + 1);
    return Array.from({ length: count }, (_, slot) => {
      const index = month * count + slot;
      const outlet = travel || month === 0
        ? (month * 3 + slot) % demoOutlets.length
        : 1 + (month * 3 + slot) % (demoOutlets.length - 1);
      const { asmName, city, store, location, brand, displayType, purpose } =
        demoOutlets[outlet];
      const serial = index + 1;
      const missed = index === 5 || index === 14;
      if (travel) {
        const start = monthKey + '-' + pad(tripDays[slot]);
        const end = monthKey + '-' + pad(tripDays[slot] + 1);
        const visit = month === 0 && slot < 4 ? purpose : slot % 2 === 0
          ? `Follow up with the ${brand} team at ${store} in ${location}. Check stock availability and confirm the next replenishment.`
          : `Visit ${store} in ${location} to review the ${brand} ${displayType.toLowerCase()} display and agree on any fixes with the outlet manager.`;
        return { serial, asmName, city, zone:demoZones[outlet], start, end,
          status: missed && start <= today ? 'Cancelled' : end >= today ? 'Planned' : 'Completed',
          purpose: missed && start <= today ? visit + ' Cancelled after the outlet rescheduled.' : visit };
      }
      const { start, end } = displayPeriod(monthKey, 1);
      const status = start > today ? 'Planned' : missed ? 'Not executed' : end < today ? 'Completed' : 'Live';
      return { serial, asmName, city, zone:demoZones[outlet], channel:channels[outlet % channels.length], start, end, status, brand, store, displayType, location,
        image: demoPhotos[outlet], hasPhoto: true };
    });
  });
}
