export const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const weeks = ['1–7','8–14','15–21','22–end'];
export const titles = { travel: 'ASM Travel', visibility: 'Store Visibility' };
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
  Object.entries(filters).every(([key,value]) => !value || (key==='asm'?asmKey(row):row[key])===value));

export function examples(tracker, year) {
  const travel = tracker==='travel';
  const cities = ['Pune','Surat','Goa','Mumbai','Delhi','Bengaluru','Chennai','Kolkata'];
  const stores = ['Dorabjee’s','Fresh Market','Orchard Foods','Nature’s Basket','Food Square','Freshpik','Daily Mart','City Grocer'];
  const names = ['Rajesh','Amit','Rakesh','Meera'];
  const displays = ['Window','FSU','One-way','Gondola'];
  const periods = [[3,5],[9,12],[20,24],[12,16],[23,26],[2,6],[16,19],[11,13],[27,33],[9,12],[18,21],[5,9],[23,27]];
  return Array.from({length: 25}, (_,i) => {
    const month = i<3 ? 0 : 1+Math.floor((i-3)/2);
    const city = (travel ? i : [3,4,0,2,1,5,6,7][i%8])%8;
    const [first,last] = periods[i%periods.length];
    const date = day => new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);
    return {serial:i+1, asmName:names[(i+month)%4], city:cities[city],start:date(first),end:date(travel?last:last+30+(i%3)*15),
      status: i===7 || i===16 ? (travel?'Cancelled':'Not executed') :
        (i%3===0 || i>20) ? 'Planned' : (!travel && i%2===0 ? 'Live' : 'Completed'),
      ...(travel ? {purpose:['Distributor review','Store visits','Team training','New market survey'][i%4]} :
        {brand:i<3?'Barilla':['Barilla','Loacker','Twinings'][i%3],store:stores[city],displayType:displays[city%4],
          location:['Camp','Adajan','Panaji','Bandra','South Extension','Indiranagar','Adyar','Salt Lake'][city],allocatedBy:names[i%4]})};
  });
}
