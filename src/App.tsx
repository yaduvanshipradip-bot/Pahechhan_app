import { useState, useEffect, useRef } from 'react';
import { db } from './firebase';
import { QRCodeSVG } from "qrcode.react";
import { Html5Qrcode } from "html5-qrcode";
import { collection, addDoc, getDocs, deleteDoc, doc, query, orderBy, updateDoc } from "firebase/firestore";

const ADMIN = { id: 'Sandeep', password: 'Admin@123' };

function App() {
  const [role, setRole] = useState('home');
  const [adminTab, setAdminTab] = useState('');
  const [employees, setEmployees] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);

  const [newEmp, setNewEmp] = useState({id:'', name:'', pass:'', pay:'', location:''});
  const [newLoc, setNewLoc] = useState({name:'', lat:'', lng:''});
  const [empLogin, setEmpLogin] = useState({id:'', pass:''});
  const [showScanner, setShowScanner] = useState(false);
  const [scanType, setScanType] = useState<'IN' | 'OUT' | null>(null);
  const [popup, setPopup] = useState('');
  const [reportData, setReportData] = useState<any>(null);
  const [reportMonthIndex, setReportMonthIndex] = useState(0);
  const [selectedQR, setSelectedQR] = useState<any>(null);
  const [dayPopup, setDayPopup] = useState<any>(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showLocationFinder, setShowLocationFinder] = useState(false);
  const [myLat, setMyLat] = useState<number | null>(null);
  const [myLng, setMyLng] = useState<number | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const popupTimerRef = useRef<any>(null);
  const isProcessingRef = useRef(false);

  useEffect(() => { loadAllData(); }, []);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadAllData = async () => {
    const empSnap = await getDocs(collection(db, "employees"));
    setEmployees(empSnap.docs.map(d => ({docId: d.id,...d.data()})));
    const locSnap = await getDocs(collection(db, "locations"));
    setLocations(locSnap.docs.map(d => ({docId: d.id,...d.data()})));
    const attSnap = await getDocs(query(collection(db, "attendance"), orderBy("timestamp", "desc")));
    setAttendance(attSnap.docs.map(d => ({docId: d.id,...d.data()})));
  }

  const getDistance = (lat1:number, lon1:number, lat2:number, lon2:number) => {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI/180; const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180; const Δλ = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(Δφ/2)*Math.sin(Δφ/2) + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)*Math.sin(Δλ/2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  }

  const addLocation = async () => {
    if(!newLoc.name ||!newLoc.lat ||!newLoc.lng) return alert('Fill all');
    await addDoc(collection(db, "locations"), {...newLoc, timestamp: new Date()});
    setNewLoc({name:'', lat:'', lng:''})
    alert('Location Added');
    loadAllData();
  }

  const removeEmployee = async (docId: string) => {
    if(confirm("Are you sure to remove this employee?")) {
      await deleteDoc(doc(db, "employees", docId));
      alert('Employee Removed');
      loadAllData();
    }
  }

  const removeLocation = async (docId: string) => {
    if(confirm("Are you sure to remove this location?")) {
      await deleteDoc(doc(db, "locations", docId));
      alert('Location Removed');
      loadAllData();
    }
  }

  const openMapWithRadius = (loc: any) => {
    navigator.geolocation.getCurrentPosition((pos) => {
      setMyLat(pos.coords.latitude);
      setMyLng(pos.coords.longitude);
      const distance = getDistance(parseFloat(loc.lat), parseFloat(loc.lng), pos.coords.latitude, pos.coords.longitude);
      const mapUrl = `https://www.google.com/maps?q=${loc.lat},${loc.lng}&z=17`;
      window.open(mapUrl, '_blank');
      setPopup(`📍 ${loc.name}\nYou are ${distance.toFixed(0)}m away from here\nPlease come within 50m to scan QR`);
    }, () => {
      const mapUrl = `https://www.google.com/maps?q=${loc.lat},${loc.lng}&z=17`;
      window.open(mapUrl, '_blank');
      setPopup(`📍 ${loc.name}\nPlease turn ON GPS to check distance`);
    });
  }

  useEffect(() => {
    if(showScanner && scanType &&!scannerRef.current){
      const isMobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
      const config = { fps: 10, qrbox: 250 };
      scannerRef.current = new Html5Qrcode("reader");
      const cameraId = isMobile? { facingMode: "environment" } : { facingMode: "user" };
      scannerRef.current.start(
        cameraId,
        config,
        (decodedText: string) => {
          if(isProcessingRef.current) return;
          isProcessingRef.current = true;
          handleAttendance(decodedText, scanType!);
        },
        () => {}
      ).catch(() => setPopup('❌ Camera access denied'));
    }
    return () => {
      if(scannerRef.current){
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
      if(popupTimerRef.current) clearTimeout(popupTimerRef.current);
    }
  }, [showScanner, scanType]);

  const startScan = (type: 'IN' | 'OUT') => {
    setScanType(type);
    setShowScanner(true);
    isProcessingRef.current = false;
  }

  const handleAttendance = (qrData:string, type: 'IN' | 'OUT') => {
    const [locName, lat, lng] = qrData.split('|');
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const dist = getDistance(parseFloat(lat), parseFloat(lng), pos.coords.latitude, pos.coords.longitude);
      let message = '';
      if(dist > 150) message = `❌ Too far! ${dist.toFixed(0)}m away`;
      else {
        const today = new Date().toISOString().split('T')[0];
        const time = new Date().toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit', hour12:false});
        const existing = attendance.find(a=>a.empId===empLogin.id && a.date===today);

        if(type === 'IN'){
          if(!existing){
            await addDoc(collection(db, "attendance"), {empId:empLogin.id, date:today, in:time, out:'', location:locName, timestamp: new Date()});
            message = `✅ IN marked at ${locName} - ${time}`;
          } else {
            message = `⚠️ IN already marked today`;
          }
        }
        else if(type === 'OUT'){
          if(existing &&!existing.out){
            await updateDoc(doc(db, "attendance", existing.docId), {out: time, timestamp: new Date()});
            message = `✅ OUT marked at ${locName} - ${time}`;
          } else if(existing && existing.out){
            message = `⚠️ OUT already marked today`;
          } else {
            message = `❌ Please mark IN first`;
          }
        }
        loadAllData();
      }
      setPopup(message);
      popupTimerRef.current = setTimeout(() => {
        setPopup('');
        isProcessingRef.current = false;
      }, 5000);
    }, ()=>{
      setPopup('❌ Turn ON GPS');
      popupTimerRef.current = setTimeout(() => {
        setPopup('');
        isProcessingRef.current = false;
      }, 5000);
    });
  }

  const closePopup = () => {
    setPopup('');
    isProcessingRef.current = false;
    if(popupTimerRef.current) clearTimeout(popupTimerRef.current);
  }

  const stopScan = () => {
    scannerRef.current?.stop().catch(() => {});
    scannerRef.current = null;
    setShowScanner(false);
    setScanType(null);
    isProcessingRef.current = false;
  }

  const showReport = (id: string) => {
    const emp = employees.find(e=>e.id===id);
    if(!emp) return alert('Employee not found');
    const empData = attendance.filter(a=>a.empId===id);
    setReportData({emp, empData});
    setReportMonthIndex(0);
  }

  const getDayStatus = (date: string, empId: string) => {
    const record = attendance.find(a=>a.empId===empId && a.date===date);
    if(!record) return {color:'red', text:'A', data:null};
    if(!record.out) return {color:'blue', text:`IN:${record.in}`, data:record};
    const inTime = new Date(`2000-01-01T${record.in}`);
    const outTime = new Date(`2000-01-01T${record.out}`);
    const hours = (outTime.getTime() - inTime.getTime()) / 1000 / 60 / 60;
    if(hours >= 8) return {color:'green', text:`${hours.toFixed(1)}h`, data:record};
    return {color:'yellow', text:`${hours.toFixed(1)}h`, data:record};
  }

  const Calendar = ({month, year, empId}:{month:number, year:number, empId:string}) => {
    const daysInMonth = new Date(year, month+1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();
    const days = [];
    for(let i=0; i<firstDay; i++) days.push(<div key={'e'+i}></div>);
    for(let d=1; d<=daysInMonth; d++){
      const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const status = getDayStatus(dateStr, empId);
      days.push(
        <div
          key={d}
          onClick={() => status.data && setDayPopup({date: dateStr,...status.data})}
          style={{background:status.color, color:'white', padding:5, borderRadius:5, textAlign:'center', fontSize:10, cursor: status.data? 'pointer' : 'default', lineHeight:'1.2'}}
        >
          {d}<br/>{status.text}
        </div>
      );
    }
    return (
      <div style={{display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:5, margin:'10px 0'}}>
        {['S','M','T','W','T','F','S'].map(d=><b key={d} style={{textAlign:'center', fontSize:12}}>{d}</b>)}
        {days}
      </div>
    )
  }

  const styles:any = {
    btn:{background:'#4f46e5', color:'white', padding:'14px', border:'none', borderRadius:'10px', width:'100%', margin:'8px 0', fontWeight:'bold', cursor:'pointer', fontSize:16},
    input:{width:'100%', padding:'12px', margin:'8px 0', border:'1px solid #ddd', borderRadius:'8px'},
    card:{background:'white', padding:'20px', borderRadius:'16px', maxWidth:'600px', margin:'20px auto', boxShadow:'0 4px 12px rgba(0,0,0,0.1)'}
  }

  return (
    <div style={{background:'#f8fafc', minHeight:'100vh', display:'flex', flexDirection:'column'}}>
      {popup && (
        <div style={{position:'fixed', top:20, left:'50%', transform:'translateX(-50%)', background:'#333', color:'white', padding:'20px', borderRadius:10, zIndex:999, textAlign:'center', minWidth:280, whiteSpace:'pre-line'}}>
          <p style={{margin:'0 0 15px 0', fontSize:16}}>{popup}</p>
          <button onClick={closePopup} style={{background:'#4f46e5', color:'white', border:'none', padding:'10px 30px', borderRadius:8, fontWeight:'bold', cursor:'pointer'}}>OK</button>
        </div>
      )}

      {dayPopup && (
        <div style={{position:'fixed', top:0, left:0, right:0, bottom:0, background:'rgba(0,0,0,0.5)', display:'flex', justifyContent:'center', alignItems:'center', zIndex:1000}} onClick={()=>setDayPopup(null)}>
          <div style={{background:'white', padding:20, borderRadius:16, minWidth:300}} onClick={(e)=>e.stopPropagation()}>
            <h4>Date: {dayPopup.date}</h4>
            <p><b>Location:</b> {dayPopup.location}</p>
            <p><b>IN Time:</b> {dayPopup.in || '--'}</p>
            <p><b>OUT Time:</b> {dayPopup.out || '--'}</p>
            <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setDayPopup(null)}>Close</button>
          </div>
        </div>
      )}

      {role==='home' && (
        <div style={{flex:1, display:'flex', flexDirection:'column'}}>
          <div style={{background:'#FF6500', color:'white', padding:'20px', display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap'}}>
            <div style={{textAlign:'left'}}>
              <h1 style={{margin:0, fontSize:28, fontWeight:'bold'}}>Sai savali Enterprise</h1>
              <p style={{margin:0, fontSize:14}}>Acoustic & Soundproofing</p>
              <p style={{margin:0, fontSize:14}}>Engineering</p>
            </div>
            <div style={{textAlign:'right', fontSize:14}}>
              <div>{currentTime.toLocaleDateString('en-IN', {day:'2-digit', month:'short', year:'numeric'})}</div>
              <div>{currentTime.toLocaleTimeString('en-IN', {hour:'2-digit', minute:'2-digit', second:'2-digit'})}</div>
            </div>
          </div>
          <div style={{flex:1, display:'flex', justifyContent:'center', alignItems:'center', padding:20}}>
            <div style={{...styles.card, width:'100%', maxWidth:400}}>
              <h2 style={{textAlign:'center', fontSize:32, fontWeight:'bold', marginBottom:20}}>PAHECHHAN</h2>
              <button style={styles.btn} onClick={()=>setRole('adminLogin')}>Admin Login</button>
              <button style={styles.btn} onClick={()=>setRole('empLogin')}>Employee Login</button>
            </div>
          </div>
          <div style={{textAlign:'center', padding:'10px', color:'#888', fontSize:12}}>
            Created by PP 9409493788
          </div>
        </div>
      )}

      {role==='adminLogin' && (
        <div style={{...styles.card, marginTop:50}}>
          <h3>Admin Login</h3>
          <input style={styles.input} placeholder="ID" id="aid"/>
          <input style={styles.input} type="password" placeholder="Password" id="apass"/>
          <button style={styles.btn} onClick={()=>{
            if((document.getElementById('aid') as HTMLInputElement).value===ADMIN.id &&
               (document.getElementById('apass') as HTMLInputElement).value===ADMIN.password) setRole('admin')
            else alert('Wrong ID/Password')
          }}>Login</button>
          <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setRole('home')}>Back</button>
        </div>
      )}

      {role==='admin' && (
        <div style={styles.card}>
          <h3>Admin Dashboard</h3>
          {!adminTab && <>
            <button style={styles.btn} onClick={()=>setAdminTab('add')}>Add Employee</button>
            <button style={styles.btn} onClick={()=>setAdminTab('remove')}>Remove</button>
            <button style={styles.btn} onClick={()=>setAdminTab('qr')}>Generate QR</button>
            <button style={styles.btn} onClick={()=>setAdminTab('report')}>Reports</button>
            <button style={{...styles.btn, background:'#ef4444', marginTop:20}} onClick={()=>setRole('home')}>Logout</button>
          </>}

          {adminTab==='add' && (
            <div>
              <h4>Add Employee</h4>
              <input style={styles.input} placeholder="Employee ID" value={newEmp.id} onChange={e=>setNewEmp({...newEmp,id:e.target.value})}/>
              <input style={styles.input} placeholder="Name" value={newEmp.name} onChange={e=>setNewEmp({...newEmp,name:e.target.value})}/>
              <input style={styles.input} placeholder="Password" value={newEmp.pass} onChange={e=>setNewEmp({...newEmp,pass:e.target.value})}/>
              <input style={styles.input} placeholder="Per Day Payment" type="number" value={newEmp.pay} onChange={e=>setNewEmp({...newEmp,pay:e.target.value})}/>
              <select style={styles.input} value={newEmp.location} onChange={e=>setNewEmp({...newEmp,location:e.target.value})}>
                <option value="">Select Location</option>
                {locations.map(l=><option key={l.docId}>{l.name}</option>)}
              </select>
              <button style={styles.btn} onClick={async ()=>{await addDoc(collection(db, "employees"), {...newEmp, timestamp: new Date()}); setNewEmp({id:'', name:'', pass:'', pay:'', location:''}); setAdminTab(''); loadAllData();}}>Create</button>
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setAdminTab('')}>Back</button>
            </div>
          )}

          {adminTab==='remove' && (
            <div>
              <h4>Remove</h4>
              <button style={styles.btn} onClick={()=>setAdminTab('removeEmp')}>Employee</button>
              <button style={styles.btn} onClick={()=>setAdminTab('removeLoc')}>Location</button>
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setAdminTab('')}>Back</button>
            </div>
          )}

          {adminTab==='removeEmp' && (
            <div>
              <h4>Remove Employee</h4>
              {employees.length === 0 && <p>No employees yet</p>}
              {employees.map(emp => (
                <div key={emp.docId} style={{display:'flex', justifyContent:'space-between', border:'1px solid #ddd', padding:10, margin:5, borderRadius:8}}>
                  <span>{emp.name} - {emp.id}</span>
                  <button style={{background:'red', color:'white', border:'none', padding:'5px 10px', borderRadius:5, cursor:'pointer'}} onClick={()=>removeEmployee(emp.docId)}>Remove</button>
                </div>
              ))}
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setAdminTab('remove')}>Back</button>
            </div>
          )}

          {adminTab==='removeLoc' && (
            <div>
              <h4>Remove Location</h4>
              {locations.length === 0 && <p>No locations yet</p>}
              {locations.map(loc => (
                <div key={loc.docId} style={{border:'1px solid #ddd', padding:10, margin:5, borderRadius:8}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center'}}>
                    <span>{loc.name}</span>
                    <div>
                      <button style={{background:'green', color:'white', border:'none', padding:'5px 10px', borderRadius:5, cursor:'pointer', marginRight:5}} onClick={()=>setSelectedQR(loc)}>Show QR</button>
                      <button style={{background:'red', color:'white', border:'none', padding:'5px 10px', borderRadius:5, cursor:'pointer'}} onClick={()=>removeLocation(loc.docId)}>Remove</button>
                    </div>
                  </div>
                </div>
              ))}
              {selectedQR && (
                <div style={{textAlign:'center', marginTop:20, padding:15, border:'2px dashed #4f46e5', borderRadius:10}}>
                  <h5>QR for: {selectedQR.name}</h5>
                  <QRCodeSVG value={`${selectedQR.name}|${selectedQR.lat}|${selectedQR.lng}`} size={200} level="H" />
                  <button style={{...styles.btn, background:'#6b7280', marginTop:10}} onClick={()=>setSelectedQR(null)}>Close QR</button>
                </div>
              )}
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setAdminTab('remove')}>Back</button>
            </div>
          )}

          {adminTab==='qr' && (
            <div>
              <h4>Generate Location QR</h4>
              <input style={styles.input} placeholder="Location Name" value={newLoc.name} onChange={e=>setNewLoc({...newLoc,name:e.target.value})}/>
              <input style={styles.input} placeholder="Latitude" type="number" value={newLoc.lat} onChange={e=>setNewLoc({...newLoc,lat:e.target.value})}/>
              <input style={styles.input} placeholder="Longitude" type="number" value={newLoc.lng} onChange={e=>setNewLoc({...newLoc,lng:e.target.value})}/>
              <button style={styles.btn} onClick={addLocation}>Save Location</button>
              {newLoc.name && newLoc.lat && newLoc.lng && (
                <div style={{textAlign:'center', marginTop:20}}>
                  <h5>Scan this QR: {newLoc.name}</h5>
                  <QRCodeSVG value={`${newLoc.name}|${newLoc.lat}|${newLoc.lng}`} size={256} level="H" />
                </div>
              )}
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setAdminTab('')}>Back</button>
            </div>
          )}

          {adminTab==='report' &&!reportData && (
            <div>
              <h4>Monthly Report</h4>
              <input style={styles.input} placeholder="Employee ID" id="rid"/>
              <button style={styles.btn} onClick={()=>showReport((document.getElementById('rid') as HTMLInputElement).value)}>Show Report</button>
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setAdminTab('')}>Back</button>
            </div>
          )}

          {reportData && (() => {
            const d = new Date();
            d.setMonth(d.getMonth() - reportMonthIndex);
            const month = d.getMonth();
            const year = d.getFullYear();
            const monthName = d.toLocaleString('en', {month:'long'});
            const monthData = reportData.empData.filter((a:any)=>{
              if(!a.date.startsWith(`${year}-${String(month+1).padStart(2,'0')}`) ||!a.in ||!a.out) return false;
              const inTime = new Date(`2000-01-01T${a.in}`);
              const outTime = new Date(`2000-01-01T${a.out}`);
              const hours = (outTime.getTime() - inTime.getTime()) / 1000 / 60 / 60;
              return hours >= 8;
            });
            const salary = monthData.length * (parseFloat(reportData.emp.pay) || 0);
            return (
              <div>
                <h4>{reportData.emp.name} - Report</h4>
                <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', margin:'10px 0'}}>
                  <button style={{padding:'8px 16px', border:'none', background:'#4f46e5', color:'white', borderRadius:8}} onClick={()=>setReportMonthIndex(reportMonthIndex < 5? reportMonthIndex + 1 : 5)} disabled={reportMonthIndex >= 5}>← Prev</button>
                  <h5 style={{margin:0}}>{monthName} {year}</h5>
                  <button style={{padding:'8px 16px', border:'none', background:'#4f46e5', color:'white', borderRadius:8}} onClick={()=>setReportMonthIndex(reportMonthIndex > 0? reportMonthIndex - 1 : 0)} disabled={reportMonthIndex <= 0}>Next →</button>
                </div>
                <Calendar month={month} year={year} empId={reportData.emp.id}/>
                <h5 style={{background:'#4f46e5', color:'white', padding:10, borderRadius:8}}> 
                  {reportMonthIndex === 0? 'Current' : reportMonthIndex + ' Month Ago'} Salary: ₹{salary}
                  <br/>
                  <span style={{fontSize:12, fontWeight:'normal'}}>Duty Days: {monthData.length}</span>
                </h5>
                <div style={{display:'flex', gap:10, fontSize:12, margin:'10px 0', flexWrap:'wrap'}}>
                  <span>🟢 8h+ = Salary</span>
                  <span>🟡 &lt;8h = No Salary</span>
                  <span>🔵 Only IN</span>
                  <span>🔴 Absent</span>
                </div>
                <button style={styles.btn} onClick={()=>{setReportData(null); setReportMonthIndex(0)}}>Back</button>
              </div>
            )
          })()}
        </div>
      )}

      {role==='empLogin' && (
        <div style={{...styles.card, marginTop:50}}>
          <h3>Employee Login</h3>
          <input style={styles.input} placeholder="ID" onChange={e=>setEmpLogin({...empLogin,id:e.target.value})}/>
          <input style={styles.input} type="password" placeholder="Password" onChange={e=>setEmpLogin({...empLogin,pass:e.target.value})}/>
          <button style={styles.btn} onClick={()=>{
            const emp = employees.find(e=>e.id===empLogin.id && e.pass===empLogin.pass);
            if(emp) { setRole('employee'); } else { alert('Wrong ID/Password'); }
          }}>Login</button>
          <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setRole('home')}>Back</button>
        </div>
      )}

      {role==='employee' && (
        <div style={styles.card}>
          <h3>Mark Attendance</h3>
          <p>Select option and scan QR at Work Location</p>
          {!showScanner &&!showLocationFinder && (
            <>
              <button style={styles.btn} onClick={()=>startScan('IN')}>IN</button>
              <button style={styles.btn} onClick={()=>startScan('OUT')}>OUT</button>
              <button style={{...styles.btn, background:'#10b981'}} onClick={()=>setShowLocationFinder(true)}>📍 Find Location</button>
              <button style={{...styles.btn, background:'#ef4444'}} onClick={()=>setRole('home')}>Logout</button>
            </>
          )}
          {showLocationFinder && (
            <div>
              <h4>Select Location to View on Map</h4>
              {locations.length === 0 && <p>No locations added yet</p>}
              {locations.map(loc => (
                <button
                  key={loc.docId}
                  style={{...styles.btn, background:'#0ea5e9'}}
                  onClick={()=>openMapWithRadius(loc)}
                >
                  📍 {loc.name}
                </button>
              ))}
              <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setShowLocationFinder(false)}>Back</button>
            </div>
          )}
          {showScanner && (
            <>
              <div id="reader" style={{width:'100%', marginTop:10}}></div>
              <button style={{...styles.btn, background:'#6b7280'}} onClick={stopScan}>Back</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
export default App;