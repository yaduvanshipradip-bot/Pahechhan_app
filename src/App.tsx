import { useState, useEffect, useRef } from 'react'; // YE LINE ADD KARO
import { db } from './firebase';
import { QRCodeSVG } from "qrcode.react";
import { Html5QrcodeScanner } from "html5-qrcode";
import { collection, addDoc, getDocs, deleteDoc, doc, query, orderBy } from "firebase/firestore";

const ADMIN = { id: 'Sandeep', password: 'Manager' };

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
  const [popup, setPopup] = useState('');
  const [reportData, setReportData] = useState<any>(null);
  const [reportMonthIndex, setReportMonthIndex] = useState(0);
  const [selectedQR, setSelectedQR] = useState<any>(null);
  const [dayPopup, setDayPopup] = useState<any>(null); // NAYA: Date click popup
  const scannerRef = useRef<any>(null);

  // FIREBASE SE DATA LOAD
  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    const empSnap = await getDocs(collection(db, "employees"));
    setEmployees(empSnap.docs.map(d => ({id: d.id,...d.data()})));

    const locSnap = await getDocs(collection(db, "locations"));
    setLocations(locSnap.docs.map(d => ({id: d.id,...d.data()})));

    const attSnap = await getDocs(query(collection(db, "attendance"), orderBy("timestamp", "desc")));
    setAttendance(attSnap.docs.map(d => ({id: d.id,...d.data()})));
  }

  const getDistance = (lat1:number, lon1:number, lat2:number, lon2:number) => {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI/180; const φ2 = lat2 * Math.PI/180;
    const Δφ = (lat2-lat1) * Math.PI/180; const Δλ = (lon2-lon1) * Math.PI/180;
    const a = Math.sin(Δφ/2)*Math.sin(Δφ/2) + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)*Math.sin(Δλ/2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  }

  const qrData = selectedQR? `${selectedQR.name}|${selectedQR.lat}|${selectedQR.lng}` : '';

  const addLocation = async () => {
    if(!newLoc.name ||!newLoc.lat ||!newLoc.lng) return alert('Fill all');
    await addDoc(collection(db, "locations"), {...newLoc, timestamp: new Date()});
    setNewLoc({name:'', lat:'', lng:''})
    alert('Location Added');
    loadAllData();
  }

  const removeEmployee = async (id: string) => {
    if(confirm("Pakka delete karna hai?")) {
      await deleteDoc(doc(db, "employees", id));
      alert('Employee Removed');
      loadAllData();
    }
  }

  const removeLocation = async (id: string) => {
    if(confirm("Pakka delete karna hai?")) {
      await deleteDoc(doc(db, "locations", id));
      alert('Location Removed');
      loadAllData();
    }
  }

  // CHANGE 1: SCANNER ME REAR CAMERA FOR MOBILE
  useEffect(() => {
    if(showScanner){
      // Mobile hai to environment/rear camera, PC hai to user/front
      const isMobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
      const config = {
        fps: 10,
        qrbox: 250,
        facingMode: isMobile? "environment" : "user" // Yahi line nayi hai
      };

      scannerRef.current = new Html5QrcodeScanner('reader', config, false);
      const onScanSuccess = (decodedText: string) => {
        handleAttendance(decodedText);
        scannerRef.current?.clear().catch(() => {});
        setShowScanner(false);
      };
      scannerRef.current.render(onScanSuccess, ()=>{}, undefined);
    }
    return () => {
      if(scannerRef.current){ scannerRef.current.clear().catch(() => {}); }
    }
  }, [showScanner]);

  const handleAttendance = (qrData:string) => {
    const [locName, lat, lng] = qrData.split('|');
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const dist = getDistance(parseFloat(lat), parseFloat(lng), pos.coords.latitude, pos.coords.longitude);
      if(dist > 50) return setPopup(`❌ Too far! ${dist.toFixed(0)}m away`);

      const today = new Date().toISOString().split('T')[0];
      const time = new Date().toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit', hour12:false});
      const existing = attendance.find(a=>a.empId===empLogin.id && a.date===today);

      if(!existing){
        await addDoc(collection(db, "attendance"), {empId:empLogin.id, date:today, in:time, out:'', location:locName, timestamp: new Date()});
        setPopup(`✅ IN marked at ${locName} - ${time}`);
      } else if(!existing.out){
        await deleteDoc(doc(db, "attendance", existing.id));
        await addDoc(collection(db, "attendance"), {...existing, out:time, timestamp: new Date()});
        setPopup(`✅ OUT marked at ${locName} - ${time}`);
      } else {
        setPopup('⚠️ Already IN and OUT today');
      }
      loadAllData();
      setTimeout(()=>setPopup(''), 3000);
    }, ()=>setPopup('❌ Turn ON GPS'));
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
    if(!record.out) return {color:'blue', text:'P', data:record};
    const inTime = new Date(`2000-01-01T${record.in}`);
    const outTime = new Date(`2000-01-01T${record.out}`);
    const hours = (outTime.getTime() - inTime.getTime()) / 1000 / 60 / 60;
    if(hours >= 8) return {color:'green', text:hours.toFixed(1)+'h', data:record};
    return {color:'yellow', text:hours.toFixed(1)+'h', data:record};
  }

  // CHANGE 2: CALENDAR ME CLICK KARNE PAR POPUP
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
          onClick={() => status.data && setDayPopup({date: dateStr,...status.data})} // CLICK PAR POPUP
          style={{background:status.color, color:'white', padding:5, borderRadius:5, textAlign:'center', fontSize:12, cursor: status.data? 'pointer' : 'default'}}
        >
          {d}<br/>{status.text}
        </div>
      );
    }
    return (
      <div style={{display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:5, margin:'10px 0'}}>
        {['S','M','T','W','T','F','S'].map(d=><b key={d} style={{textAlign:'center'}}>{d}</b>)}
        {days}
      </div>
    )
  }

  const styles:any = {
    btn:{background:'#4f46e5', color:'white', padding:'14px', border:'none', borderRadius:'10px', width:'100%', margin:'8px 0', fontWeight:'bold', cursor:'pointer'},
    input:{width:'100%', padding:'12px', margin:'8px 0', border:'1px solid #ddd', borderRadius:'8px'},
    card:{background:'white', padding:'20px', borderRadius:'16px', maxWidth:'600px', margin:'20px auto', boxShadow:'0 4px 12px rgba(0,0,0,0.1)'}
  }

  return (
    <div style={{background:'#f8fafc', minHeight:'100vh', padding:'20px'}}>
      {popup && <div style={{position:'fixed', top:20, left:'50%', transform:'translateX(-50%)', background:'#333', color:'white', padding:'12px 20px', borderRadius:10, zIndex:999}}>{popup}</div>}

      {/* NAYA: DATE CLICK POPUP */}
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
        <div style={styles.card}>
          <h2 style={{textAlign:'center'}}>GPS Attendance</h2>
          <button style={styles.btn} onClick={()=>setRole('adminLogin')}>Admin Login</button>
          <button style={styles.btn} onClick={()=>setRole('empLogin')}>Employee Login</button>
        </div>
      )}

      {role==='adminLogin' && (
        <div style={styles.card}>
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
                {locations.map(l=><option key={l.id}>{l.name}</option>)}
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
                <div key={emp.id} style={{display:'flex', justifyContent:'space-between', border:'1px solid #ddd', padding:10, margin:5, borderRadius:8}}>
                  <span>{emp.name} - {emp.id}</span>
                  <button style={{background:'red', color:'white', border:'none', padding:'5px 10px', borderRadius:5, cursor:'pointer'}} onClick={()=>removeEmployee(emp.id)}>Remove</button>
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
                <div key={loc.id} style={{border:'1px solid #ddd', padding:10, margin:5, borderRadius:8}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center'}}>
                    <span>{loc.name}</span>
                    <div>
                      <button style={{background:'green', color:'white', border:'none', padding:'5px 10px', borderRadius:5, cursor:'pointer', marginRight:5}} onClick={()=>setSelectedQR(loc)}>Show QR</button>
                      <button style={{background:'red', color:'white', border:'none', padding:'5px 10px', borderRadius:5, cursor:'pointer'}} onClick={()=>removeLocation(loc.id)}>Remove</button>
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
            const monthData = reportData.empData.filter((a:any)=>a.date.startsWith(`${year}-${String(month+1).padStart(2,'0')}`) && a.in && a.out);
            const salary = monthData.length * parseFloat(reportData.emp.pay || 0);

            return (
              <div>
                <h4>{reportData.emp.name} - Report</h4>
                <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', margin:'10px 0'}}>
                  <button style={{padding:'8px 16px', border:'none', background:'#4f46e5', color:'white', borderRadius:8}} onClick={()=>setReportMonthIndex(reportMonthIndex < 5? reportMonthIndex + 1 : 5)} disabled={reportMonthIndex >= 5}>← Prev</button>
                  <h5 style={{margin:0}}>{monthName} {year}</h5>
                  <button style={{padding:'8px 16px', border:'none', background:'#4f46e5', color:'white', borderRadius:8}} onClick={()=>setReportMonthIndex(reportMonthIndex > 0? reportMonthIndex - 1 : 0)} disabled={reportMonthIndex <= 0}>Next →</button>
                </div>
                <Calendar month={month} year={year} empId={reportData.emp.id}/>
                <h5 style={{background:'#4f46e5', color:'white', padding:10, borderRadius:8}}> {reportMonthIndex === 0? 'Current' : reportMonthIndex + ' Month Ago'} Salary: ₹{salary}</h5>
                <div style={{display:'flex', gap:10, fontSize:12, margin:'10px 0', flexWrap:'wrap'}}>
                  <span>🟢 8h+</span><span>🟡 {'<8h'}</span><span>🔵 Present</span><span>🔴 Absent</span>
                </div>
                <button style={styles.btn} onClick={()=>{setReportData(null); setReportMonthIndex(0)}}>Back</button>
              </div>
            )
          })()}
        </div>
      )}

      {role==='empLogin' && (
        <div style={styles.card}>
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
          <p>Scan QR at Work Location</p>
          {!showScanner && <button style={styles.btn} onClick={()=>setShowScanner(true)}>📷 Scan QR</button>}
          <div id="reader" style={{width:'100%'}}></div>
          <button style={{...styles.btn, background:'#6b7280'}} onClick={()=>setRole('home')}>Logout</button>
        </div>
      )}
    </div>
  )
}
export default App;