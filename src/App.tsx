/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { 
  LayoutDashboard, 
  Users, 
  Kanban, 
  BarChart3, 
  Settings, 
  HelpCircle, 
  Plus, 
  Search, 
  Bell,
  LogOut,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  MoreVertical,
  Edit2,
  Trash2,
  Filter,
  ArrowUpDown,
  MoveRight,
  Sun,
  Moon
} from "lucide-react";
import React, { useState, useEffect, useMemo, ReactNode, FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  collection, 
  query, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp, 
  orderBy,
  where,
  getDocs
} from "firebase/firestore";
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User, signOut } from "firebase/auth";
import { db, auth } from "./lib/firebase";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from "recharts";

// Types
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

type Priority = "low" | "medium" | "high";
type Status = "pending" | "in-progress" | "completed";
type MemberStatus = "active" | "away" | "offline";

interface Task {
  id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  assigneeId: string;
  dueDate?: string;
  createdAt: any;
  updatedAt: any;
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar: string;
  status: MemberStatus;
  bio?: string;
}

interface Activity {
  id: string;
  type: string;
  message: string;
  userId: string;
  timestamp: any;
  relatedId?: string;
}

// Components
const SidebarItem = ({ 
  icon: Icon, 
  label, 
  id, 
  active, 
  onClick 
}: { 
  icon: any, 
  label: string, 
  id: string, 
  active: boolean, 
  onClick: () => void 
}) => (
  <button
    id={`sidebar-item-${id}`}
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors ${
      active 
        ? "bg-indigo-500/10 text-indigo-400" 
        : "text-gray-400 hover:text-white"
    }`}
  >
    <Icon size={18} className={active ? "text-indigo-400" : "text-gray-400"} />
    <span className="text-sm font-medium">{label}</span>
  </button>
);

const Card = ({ children, className = "", id, onClick }: { children: ReactNode, className?: string, id?: string, key?: string | number, onClick?: () => void }) => (
  <div 
    id={id} 
    onClick={onClick}
    className={`bg-[#1a1a1c] border border-white/5 rounded-xl overflow-hidden ${className}`}
  >
    {children}
  </div>
);

const Badge = ({ children, type }: { children: ReactNode, type: string }) => {
  const styles: Record<string, string> = {
    high: "bg-red-500/10 text-red-400 border border-red-500/20",
    medium: "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20",
    low: "bg-gray-500/10 text-gray-500 border border-gray-500/20",
    pending: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
    "in-progress": "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20",
    completed: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
    active: "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
    away: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
    offline: "bg-gray-500/10 text-gray-500 border border-gray-500/20",
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${styles[type] || styles.low}`}>
      {children}
    </span>
  );
};

export default function App() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // Modal states
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);

  // Seed initial data if needed
  useEffect(() => {
    if (!user || loading) return;
    
    // Simple seed check
    const seedData = async () => {
      try {
        const taskSnap = await getDocs(collection(db, "tasks"));
        if (taskSnap.empty) {
          const demoTasks = [
            { title: "Rediseñar Dashboard", description: "Mejorar la visualización de métricas críticas y carga de trabajo.", status: "in-progress", priority: "high", assigneeId: "demo1", createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
            { title: "Review de Seguridad", description: "Auditar los permisos de Firestore y autenticación Google.", status: "pending", priority: "medium", assigneeId: "demo2", createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
            { title: "Optimizar Assets", description: "Comprimir imágenes y optimizar fuentes para carga rápida.", status: "completed", priority: "low", assigneeId: "demo1", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
          ];
          for (const t of demoTasks) {
            try {
              await addDoc(collection(db, "tasks"), t);
            } catch (e) {
              handleFirestoreError(e, OperationType.WRITE, "tasks");
            }
          }
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.GET, "tasks");
      }

      try {
        const memberSnap = await getDocs(collection(db, "members"));
        if (memberSnap.empty) {
          const demoMembers = [
            { id: "demo1", name: "Alex Rivera", email: "alex@syncro.os", role: "Diseñador Senior", status: "active", avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Alex" },
            { id: "demo2", name: "Sarah Chen", email: "sarah@syncro.os", role: "Ingeniera DevOps", status: "away", avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah" }
          ];
          for (const m of demoMembers) {
            try {
              const { id, ...data } = m;
              await addDoc(collection(db, "members"), data);
            } catch (e) {
              handleFirestoreError(e, OperationType.WRITE, "members");
            }
          }
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.GET, "members");
      }
    };
    seedData();
  }, [user, loading]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!user) return;

    const unsubTasks = onSnapshot(query(collection(db, "tasks"), orderBy("createdAt", "desc")), (snap) => {
      setTasks(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Task)));
    }, (e) => handleFirestoreError(e, OperationType.GET, "tasks"));

    const unsubMembers = onSnapshot(collection(db, "members"), (snap) => {
      setMembers(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as TeamMember)));
    }, (e) => handleFirestoreError(e, OperationType.GET, "members"));

    const unsubActivities = onSnapshot(query(collection(db, "activities"), orderBy("timestamp", "desc")), (snap) => {
      setActivities(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Activity)));
    }, (e) => handleFirestoreError(e, OperationType.GET, "activities"));

    return () => {
      unsubTasks();
      unsubMembers();
      unsubActivities();
    };
  }, [user]);

  const handleGoogleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const stats = useMemo(() => {
    const pending = tasks.filter(t => t.status === "pending").length;
    const inProgress = tasks.filter(t => t.status === "in-progress").length;
    const completed = tasks.filter(t => t.status === "completed").length;
    
    // Member metrics
    const memberLoads = members.map(m => {
      const count = tasks.filter(t => t.assigneeId === m.id && t.status !== "completed").length;
      return { id: m.id, name: m.name, count };
    });

    const overloaded = memberLoads.filter(l => l.count > 5).map(l => l.name);
    const free = members.filter(m => !tasks.some(t => t.assigneeId === m.id && t.status !== "completed")).map(m => m.name);

    return { pending, inProgress, completed, memberLoads, overloaded, free };
  }, [tasks, members]);

  const dashboardData = [
    { name: "Pendiente", count: stats.pending },
    { name: "En Progreso", count: stats.inProgress },
    { name: "Completado", count: stats.completed },
  ];

  const colors = ["#F59E0B", "#6366F1", "#10B981"];

  if (loading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[#0f0f11] px-6">
        <Card className="max-w-md w-full p-8 text-center space-y-6">
          <div className="w-16 h-16 bg-indigo-500 rounded-2xl flex items-center justify-center text-white mx-auto">
            <LayoutDashboard size={32} />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-white">Bienvenido a Syncro OS</h1>
            <p className="text-gray-500">Gestiona tus proyectos y equipos en un entorno de alto rendimiento.</p>
          </div>
          <button
            id="login-button"
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-3 bg-[#161618] border border-white/5 py-3 rounded-xl font-medium hover:bg-white/5 transition-all"
          >
            <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
            <span>Continuar con Google</span>
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#0f0f11] text-gray-100 font-sans">
      {/* Sidebar */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.aside
            initial={{ x: -260 }}
            animate={{ x: 0 }}
            exit={{ x: -260 }}
            className="w-64 bg-[#161618] border-r border-white/5 flex flex-col z-30"
          >
            <div className="p-6">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-indigo-500 rounded-lg flex items-center justify-center font-bold text-white">
                  S
                </div>
                <span className="text-lg font-semibold tracking-tight">Syncro OS</span>
              </div>
            </div>

            <div className="px-4 space-y-1 overflow-y-auto flex-1 custom-scrollbar">
              <SidebarItem 
                id="dashboard"
                icon={LayoutDashboard} 
                label="Dashboard" 
                active={activeTab === "dashboard"} 
                onClick={() => setActiveTab("dashboard")} 
              />
              <SidebarItem 
                id="team"
                icon={Users} 
                label="Miembros" 
                active={activeTab === "team"} 
                onClick={() => setActiveTab("team")} 
              />
              <SidebarItem 
                id="tasks"
                icon={Kanban} 
                label="Tareas" 
                active={activeTab === "tasks"} 
                onClick={() => setActiveTab("tasks")} 
              />
              <SidebarItem 
                id="reports"
                icon={BarChart3} 
                label="Reportes" 
                active={activeTab === "reports"} 
                onClick={() => setActiveTab("reports")} 
              />
              <SidebarItem 
                id="settings"
                icon={Settings} 
                label="Ajustes" 
                active={activeTab === "settings"} 
                onClick={() => setActiveTab("settings")} 
              />
            </div>

            <div className="p-4 mt-auto border-t border-white/5">
              <div className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/5 cursor-pointer transition-colors group">
                <img src={user.photoURL || undefined} className="w-8 h-8 rounded-full bg-gray-700" alt="Avatar" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{user.displayName}</p>
                  <button 
                    onClick={handleLogout}
                    className="text-[10px] text-gray-500 group-hover:text-red-400 font-bold uppercase tracking-wider transition-colors"
                  >
                    Desconectar
                  </button>
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="h-16 border-b border-white/5 flex items-center justify-between px-8 bg-[#0f0f11] z-20 shrink-0">
          <div className="flex items-center gap-6">
            <h1 className="text-xl font-medium">
              {activeTab === "dashboard" && "Dashboard de Equipo"}
              {activeTab === "tasks" && "Gestión de Tareas"}
              {activeTab === "team" && "Directorio del Equipo"}
              {activeTab === "reports" && "Análisis y Reportes"}
              {activeTab === "settings" && "Configuración"}
            </h1>
            <div className="relative hidden lg:block">
              <input 
                type="text" 
                placeholder="Buscar tarea..." 
                className="bg-[#1a1a1c] border border-white/10 rounded-full px-4 py-1.5 text-sm w-64 focus:outline-none focus:border-indigo-500 transition-all text-gray-200"
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => {
                setEditingTask(null);
                setIsTaskModalOpen(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-sm px-4 py-1.5 rounded-md transition-all flex items-center gap-2 text-white font-medium"
            >
              <Plus size={16} />
              <span>Nueva Tarea</span>
            </button>
          </div>
        </header>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
          <div className="max-w-7xl mx-auto space-y-8">
            {activeTab === "dashboard" && <DashboardView stats={stats} tasks={tasks} dashboardData={dashboardData} colors={["#6366F1", "#F59E0B", "#10B981"]} />}
            {activeTab === "tasks" && <TasksView tasks={tasks} members={members} onEdit={(t: any) => { setEditingTask(t); setIsTaskModalOpen(true); }} />}
            {activeTab === "team" && <TeamView members={members} onEdit={(m: any) => { setEditingMember(m); setIsMemberModalOpen(true); }} onAdd={() => { setEditingMember(null); setIsMemberModalOpen(true); }} />}
            {activeTab === "reports" && <ReportsView tasks={tasks} members={members} activities={activities} />}
            {activeTab === "settings" && <SettingsView user={user} isDarkMode={isDarkMode} setIsDarkMode={setIsDarkMode} />}
          </div>
        </div>
      </main>

      {/* Modals */}
      {isTaskModalOpen && (
        <TaskModal 
          isOpen={isTaskModalOpen} 
          onClose={() => setIsTaskModalOpen(false)} 
          members={members} 
          task={editingTask}
        />
      )}
      {isMemberModalOpen && (
        <MemberModal 
          isOpen={isMemberModalOpen} 
          onClose={() => setIsMemberModalOpen(false)} 
          member={editingMember}
        />
      )}
    </div>
  );
}

// Sub-views
function DashboardView({ stats, tasks, dashboardData, colors }: any) {
  return (
    <div className="space-y-8">
      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard label="Tareas Pendientes" value={stats.pending} icon={Clock} color="indigo" />
        <MetricCard label="En Progreso" value={stats.inProgress} icon={MoveRight} color="amber" />
        <MetricCard label="Completadas" value={stats.completed} icon={CheckCircle2} color="emerald" />
        <MetricCard label="Carga Crítica" value={stats.overloaded.length} icon={AlertCircle} color="red" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-6 flex flex-col min-h-[400px]">
          <div className="flex justify-between items-center mb-6">
            <h3 className="font-medium text-gray-100">Productividad del Equipo</h3>
            <span className="text-xs text-indigo-400 font-semibold cursor-pointer">Ver reporte detallado</span>
          </div>
          <div className="flex-1 min-h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboardData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#6b7280" }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#6b7280" }} />
                <Tooltip 
                  cursor={{ fill: "rgba(255,255,255,0.02)" }}
                  contentStyle={{ backgroundColor: "#1a1a1c", border: "1px solid rgba(255,255,255,0.05)", borderRadius: "8px" }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={40}>
                  {dashboardData.map((entry: any, index: number) => (
                    <Cell key={`cell-${index}`} fill={colors[index % colors.length]} fillOpacity={0.8} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-6 space-y-6">
          <h3 className="font-medium text-gray-100">Estado del Equipo</h3>
          
          <div className="space-y-5">
            {stats.overloaded.length > 0 && (
              <div className="p-4 bg-red-500/5 border border-red-500/10 rounded-lg space-y-2">
                <div className="flex items-center gap-2 text-red-400">
                  <AlertCircle size={14} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">Carga Crítica</span>
                </div>
                <p className="text-xs text-gray-400">
                  {stats.overloaded.join(", ")} {stats.overloaded.length === 1 ? "necesita" : "necesitan"} apoyo inmediato. 
                </p>
              </div>
            )}

            <div className="space-y-3">
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Distribución de Recursos</p>
              <div className="flex gap-1 h-2 rounded-full overflow-hidden bg-white/5">
                <div className="h-full bg-indigo-500" style={{ width: "45%" }}></div>
                <div className="h-full bg-amber-500" style={{ width: "25%" }}></div>
                <div className="h-full bg-emerald-500" style={{ width: "20%" }}></div>
              </div>
              <div className="flex justify-between text-[10px] text-gray-500 font-medium">
                <span>45% ocupado</span>
                <span>20% libre</span>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Disponibilidad</p>
              <div className="flex flex-wrap gap-2">
                {stats.free.map((name: string) => (
                  <div key={name} className="flex items-center gap-2 bg-white/5 px-2 py-1 rounded-md">
                    <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></div>
                    <span className="text-[10px] text-gray-300">{name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function TasksView({ tasks, onEdit }: any) {
  const columns: Status[] = ["pending", "in-progress", "completed"];
  const labels: Record<Status, string> = {
    pending: "Pendiente",
    "in-progress": "En Proceso",
    completed: "Finalizado"
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
        {columns.map(status => (
          <div key={status} className="flex flex-col bg-[#161618] rounded-xl border border-white/5 overflow-hidden">
            <div className="p-4 border-b border-white/5 flex items-center justify-between">
              <h3 className="font-medium text-sm text-gray-100">{labels[status]}</h3>
              <span className="text-[10px] font-bold text-gray-500 bg-white/5 px-2 py-0.5 rounded-full">
                {tasks.filter((t: any) => t.status === status).length}
              </span>
            </div>
            
            <div className="p-4 space-y-4 min-h-[400px] overflow-y-auto custom-scrollbar">
              {tasks.filter((t: any) => t.status === status).map((task: any) => (
                <motion.div layout id={`task-${task.id}`} key={task.id}>
                  <Card 
                    onClick={() => onEdit(task)}
                    className="p-4 space-y-3 group hover:bg-white/[0.02] cursor-pointer transition-colors border-transparent hover:border-white/10"
                  >
                    <div className="flex justify-between items-start">
                      <Badge type={task.priority}>{task.priority}</Badge>
                      <div className="flex items-center gap-2">
                        {task.status !== "completed" && (
                          <button 
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                await updateDoc(doc(db, "tasks", task.id), {
                                  status: "completed",
                                  updatedAt: serverTimestamp()
                                });
                              } catch (err) {
                                console.error("Error finalizando tarea:", err);
                                handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
                              }
                            }}
                            className="p-1.5 text-gray-500 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-md transition-all"
                            title="Marcar como finalizada"
                          >
                            <CheckCircle2 size={14} />
                          </button>
                        )}
                        <button 
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (window.confirm("¿Estás seguro de eliminar esta tarea permanentemente?")) {
                              try {
                                await deleteDoc(doc(db, "tasks", task.id));
                              } catch (err) {
                                console.error("Error eliminando tarea:", err);
                                handleFirestoreError(err, OperationType.DELETE, `tasks/${task.id}`);
                              }
                            }
                          }}
                          className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-all"
                          title="Eliminar tarea"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <h4 className="text-sm font-medium text-gray-200 line-clamp-2">{task.title}</h4>
                    <p className="text-[11px] text-gray-500 line-clamp-2 leading-relaxed">{task.description}</p>
                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                      <div className="flex items-center gap-1.5 text-gray-500">
                        <Clock size={10} />
                        <span className="text-[10px]">{task.dueDate || "Hoy"}</span>
                      </div>
                      <div className="w-5 h-5 bg-gray-800 rounded-lg flex items-center justify-center text-[8px] font-bold text-gray-400">
                        {task.assigneeId ? task.assigneeId.substring(0, 2).toUpperCase() : "..."}
                      </div>
                    </div>
                  </Card>
                </motion.div>
              ))}
              {tasks.filter((t: any) => t.status === status).length === 0 && (
                <div className="flex flex-col items-center justify-center h-48 border-2 border-dashed border-white/5 rounded-xl">
                  <span className="text-xs text-gray-500">Sin tareas en esta etapa</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TeamView({ members, onEdit, onAdd }: any) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {members.map((member: any) => (
          <Card 
            key={member.id} 
            onClick={() => onEdit(member)}
            className="p-6 group hover:border-white/10 transition-all text-center space-y-4 flex flex-col items-center cursor-pointer"
          >
            <div className="relative">
              <img 
                src={member.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${member.id}`} 
                className="w-16 h-16 rounded-xl border border-white/10 filter grayscale group-hover:grayscale-0 transition-all" 
                alt={member.name} 
              />
              <div className={`absolute -bottom-1 -right-1 w-3 h-3 rounded-full border-2 border-[#1a1a1c] ${
                member.status === "active" ? "bg-emerald-500" : member.status === "away" ? "bg-amber-500" : "bg-gray-700"
              }`} />
            </div>
            
            <div className="space-y-1">
              <h3 className="font-medium text-gray-100">{member.name}</h3>
              <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">{member.role}</p>
            </div>

            <Badge type={member.status}>{member.status}</Badge>

            <div className="flex items-center justify-center gap-3 pt-2 opacity-0 group-hover:opacity-100 transition-all">
              <button 
                onClick={() => onEdit(member)}
                className="text-gray-500 hover:text-indigo-400 font-medium text-xs transition-colors"
              >
                Editar
              </button>
              <button 
                onClick={async (e) => {
                  e.stopPropagation();
                  if (window.confirm(`¿Seguro que quieres eliminar a ${member.name}?`)) {
                    try {
                      await deleteDoc(doc(db, "members", member.id));
                    } catch (e) {
                      console.error("Error eliminando miembro:", e);
                      handleFirestoreError(e, OperationType.DELETE, `members/${member.id}`);
                    }
                  }
                }}
                className="text-gray-500 hover:text-red-400 font-medium text-xs transition-colors px-2 py-1 hover:bg-red-500/10 rounded-md"
              >
                Eliminar
              </button>
            </div>
          </Card>
        ))}
        <button 
          onClick={onAdd}
          className="p-6 rounded-xl border-2 border-dashed border-white/5 hover:border-white/10 transition-all flex flex-col items-center justify-center gap-3 text-gray-500 hover:text-gray-300 group"
        >
          <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center group-hover:bg-white/10 transition-colors">
            <Plus size={20} />
          </div>
          <span className="text-xs font-medium">Añadir Miembro</span>
        </button>
      </div>
    </div>
  );
}

function ReportsView({ tasks, members, activities }: any) {
  const memberInsights = useMemo(() => {
    const loads = members.map((m: any) => {
      const activeTasks = tasks.filter((t: any) => t.assigneeId === m.id && t.status !== "completed");
      return {
        ...m,
        taskCount: activeTasks.length,
      };
    });

    const sorted = [...loads].sort((a, b) => b.taskCount - a.taskCount);
    const top = sorted.length > 0 && sorted[0].taskCount > 0 ? sorted[0] : null;
    const idle = loads.filter((m: any) => m.taskCount === 0);

    return { top, idle, all: sorted };
  }, [tasks, members]);

  const productivityData = [
    { name: "Lun", tasks: 4 },
    { name: "Mar", tasks: 7 },
    { name: "Mie", tasks: 5 },
    { name: "Jue", tasks: 9 },
    { name: "Vie", tasks: 6 },
    { name: "Sab", tasks: 2 },
    { name: "Dom", tasks: 1 },
  ];

  return (
    <div className="space-y-8">
      {/* Top Insights */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6 border-l-4 border-l-indigo-500">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-indigo-500/10 rounded-xl text-indigo-400">
              <ArrowUpDown size={24} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Mayor Carga de Trabajo</p>
              {memberInsights.top ? (
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xl font-medium text-white">{memberInsights.top.name}</span>
                  <span className="text-xs bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full">
                    {memberInsights.top.taskCount} tareas activas
                  </span>
                </div>
              ) : (
                <p className="text-sm text-gray-400 mt-1">Sin tareas asignadas</p>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-6 border-l-4 border-l-emerald-500">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-emerald-500/10 rounded-xl text-emerald-400">
              <Users size={24} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Miembros Disponibles</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xl font-medium text-white">{memberInsights.idle.length}</span>
                <span className="text-xs text-gray-400">sin tareas pendientes</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-6 space-y-6">
            <h3 className="font-medium text-gray-100">Productividad Semanal</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productivityData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#6b7280" }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#6b7280" }} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: "#1a1a1c", border: "1px solid rgba(255,255,255,0.05)", borderRadius: "8px" }}
                  />
                  <Bar dataKey="tasks" fill="#6366F1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-6">
            <h3 className="font-medium text-gray-100 mb-6">Distribución por Miembro</h3>
            <div className="space-y-4">
              {memberInsights.all.map((m: any) => (
                <div key={m.id} className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-300">{m.name}</span>
                    <span className="text-gray-500">{m.taskCount} tareas</span>
                  </div>
                  <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                    <div 
                      className={`h-full transition-all ${m.taskCount > 5 ? 'bg-red-500' : 'bg-indigo-500'}`} 
                      style={{ width: `${Math.min((m.taskCount / 10) * 100, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6 flex flex-col h-full max-h-[600px]">
            <h3 className="font-medium text-gray-100 mb-6">Disponibilidad Inmediata</h3>
            <div className="space-y-4 overflow-y-auto custom-scrollbar flex-1 pr-2">
              {memberInsights.idle.length > 0 ? (
                memberInsights.idle.map((m: any) => (
                  <div key={m.id} className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                    <img src={m.avatar || undefined} className="w-10 h-10 rounded-lg grayscale" alt="" />
                    <div>
                      <p className="text-sm font-medium text-gray-200">{m.name}</p>
                      <p className="text-[10px] text-emerald-400 font-bold uppercase">Disponible</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-12">
                  <HelpCircle className="mx-auto text-gray-600 mb-3" size={32} />
                  <p className="text-xs text-gray-500">Todo el equipo tiene tareas activas</p>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6 flex flex-col">
            <h3 className="font-medium text-gray-100 mb-6">Actividad Reciente</h3>
            <div className="space-y-5 overflow-y-auto custom-scrollbar pr-2 max-h-[300px]">
              {activities.length > 0 ? activities.map((act: any) => (
                <div key={act.id} className="flex gap-4 group cursor-pointer">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0 group-hover:bg-white/10 transition-colors">
                    <Clock size={12} className="text-gray-500" />
                  </div>
                  <div>
                    <p className="text-xs text-gray-300 leading-tight mb-1">{act.message}</p>
                    <p className="text-[10px] text-gray-500 font-medium">justo ahora</p>
                  </div>
                </div>
              )) : (
                <div className="text-center py-8">
                  <p className="text-xs text-gray-600">Sin actividad reciente</p>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function SettingsView({ user }: any) {
  return (
    <div className="space-y-8 max-w-2xl mx-auto">
      <Card className="p-8 space-y-8">
        <div className="space-y-6">
          <h3 className="font-medium text-gray-100">Perfil del Usuario</h3>
          <div className="flex items-center gap-6">
            <img src={user.photoURL || undefined} className="w-20 h-20 rounded-2xl border border-white/5" alt="Profile" />
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Workspace Member</p>
              <p className="text-xl font-medium text-white">{user.displayName}</p>
              <p className="text-sm text-gray-500">{user.email}</p>
            </div>
          </div>
        </div>

        <div className="pt-8 border-t border-white/5 space-y-6">
          <h3 className="font-medium text-gray-100">Preferencias de Sistema</h3>
          <div className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/5">
            <div className="flex items-center gap-4">
              <div className="p-2 bg-[#0f0f11] rounded-lg">
                <Moon size={20} className="text-indigo-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-200">Tema Oscuro (Syncro Black)</p>
                <p className="text-xs text-gray-500">Este tema está optimizado para pantallas OLED.</p>
              </div>
            </div>
            <div className="w-10 h-5 bg-indigo-600 rounded-full relative">
              <div className="absolute right-1 top-1 w-3 h-3 bg-white rounded-full" />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function MemberModal({ isOpen, onClose, member }: any) {
  const [formData, setFormData] = useState({
    name: member?.name || "",
    email: member?.email || "",
    role: member?.role || "",
    status: member?.status || "active",
    avatar: member?.avatar || ""
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (member?.id) {
        await updateDoc(doc(db, "members", member.id), formData);
      } else {
        await addDoc(collection(db, "members"), formData);
      }
      onClose();
    } catch (error) {
      handleFirestoreError(error, member?.id ? OperationType.UPDATE : OperationType.CREATE, member?.id ? `members/${member.id}` : "members");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-[#1a1a1c] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/5"
      >
        <div className="px-6 py-4 border-b border-white/5 flex justify-between items-center">
          <h3 className="font-medium text-gray-100">{member ? "Editar Miembro" : "Nuevo Miembro"}</h3>
          <button onClick={onClose} className="p-2 text-gray-500 hover:text-white transition-colors">
            <Plus size={20} className="rotate-45" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Nombre</label>
              <input 
                required
                type="text" 
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                placeholder="Nombre completo"
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Email</label>
              <input 
                required
                type="email" 
                value={formData.email}
                onChange={(e) => setFormData({...formData, email: e.target.value})}
                placeholder="email@syncro.os"
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Rol</label>
              <input 
                required
                type="text" 
                value={formData.role}
                onChange={(e) => setFormData({...formData, role: e.target.value})}
                placeholder="Ej. Developer, Designer..."
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Estado</label>
              <select 
                value={formData.status}
                onChange={(e) => setFormData({...formData, status: e.target.value as MemberStatus})}
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
              >
                <option value="active">Activo</option>
                <option value="away">Ausente</option>
                <option value="offline">Desconectado</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-indigo-600 text-white py-2.5 rounded-lg font-medium hover:bg-indigo-500 transition-all active:scale-[0.98]"
          >
            {member ? "Guardar Cambios" : "Añadir al Equipo"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}

function TaskModal({ isOpen, onClose, members, task }: any) {
  const [formData, setFormData] = useState({
    title: task?.title || "",
    description: task?.description || "",
    status: task?.status || "pending",
    priority: task?.priority || "medium",
    assigneeId: task?.assigneeId || "",
    dueDate: task?.dueDate || ""
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (task?.id) {
        await updateDoc(doc(db, "tasks", task.id), {
          ...formData,
          updatedAt: serverTimestamp()
        });
      } else {
        await addDoc(collection(db, "tasks"), {
          ...formData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      onClose();
    } catch (error) {
      handleFirestoreError(error, task?.id ? OperationType.UPDATE : OperationType.CREATE, task?.id ? `tasks/${task.id}` : "tasks");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-[#1a1a1c] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/5"
      >
        <div className="px-6 py-4 border-b border-white/5 flex justify-between items-center">
          <h3 className="font-medium text-gray-100">{task ? "Editar Tarea" : "Nueva Tarea"}</h3>
          <button onClick={onClose} className="p-2 text-gray-500 hover:text-white transition-colors">
            <Plus size={20} className="rotate-45" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Título</label>
              <input 
                required
                type="text" 
                value={formData.title}
                onChange={(e) => setFormData({...formData, title: e.target.value})}
                placeholder="Nombre de la tarea"
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Descripción</label>
              <textarea 
                rows={3}
                value={formData.description}
                onChange={(e) => setFormData({...formData, description: e.target.value})}
                placeholder="Detalles del trabajo..."
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200 resize-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Prioridad</label>
                <select 
                  value={formData.priority}
                  onChange={(e) => setFormData({...formData, priority: e.target.value as Priority})}
                  className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
                >
                  <option value="low">Baja</option>
                  <option value="medium">Media</option>
                  <option value="high">Alta</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Estado</label>
                <select 
                  value={formData.status}
                  onChange={(e) => setFormData({...formData, status: e.target.value as Status})}
                  className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
                >
                  <option value="pending">Pendiente</option>
                  <option value="in-progress">En Marcha</option>
                  <option value="completed">Terminada</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1.5 block">Asignar a</label>
              <select 
                value={formData.assigneeId}
                onChange={(e) => setFormData({...formData, assigneeId: e.target.value})}
                className="w-full px-4 py-2 bg-[#0f0f11] border border-white/5 rounded-lg text-sm focus:border-indigo-500 outline-none text-gray-200"
              >
                <option value="">Sin asignar</option>
                {members.map((m: any) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 bg-indigo-600 text-white py-2.5 rounded-lg font-medium hover:bg-indigo-500 transition-all active:scale-[0.98]"
            >
              {task ? "Actualizar Tarea" : "Crear Tarea"}
            </button>

            {task && (
              <button
                type="button"
                onClick={async () => {
                  if (window.confirm("¿Estás seguro de eliminar esta tarea permanentemente?")) {
                    try {
                      console.log("Eliminando tarea con ID:", task.id);
                      await deleteDoc(doc(db, "tasks", task.id));
                      onClose();
                    } catch (err) {
                      console.error("Error eliminando tarea en modal:", err);
                      handleFirestoreError(err, OperationType.DELETE, `tasks/${task.id}`);
                    }
                  }
                }}
                className="p-2.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 border border-white/5 rounded-lg transition-all"
                title="Eliminar tarea"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
        </form>
      </motion.div>
    </div>
  );
}

function MetricCard({ label, value, icon: Icon, color }: any) {
  const colors: Record<string, string> = {
    indigo: "text-indigo-400",
    amber: "text-amber-400",
    emerald: "text-emerald-400",
    red: "text-red-400",
  };
  
  return (
    <Card className="p-5 h-28 flex flex-col justify-between">
      <span className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">{label}</span>
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-light tracking-tight text-white">{value}</span>
          <span className={`text-[10px] font-medium ${colors[color]}`}>+0%</span>
        </div>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center bg-white/5 ${colors[color]}`}>
          <Icon size={16} />
        </div>
      </div>
    </Card>
  );
}
