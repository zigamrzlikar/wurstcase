// Loaded by Windows PowerShell. Launch the project with a fresh AppContainer SID,
// no network capabilities and access to just the disposable working copy.
using System;
using System.IO;
using System.Text;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;

public static class WindowsSandbox {
    [StructLayout(LayoutKind.Sequential)]
    struct Startup {
        public int size;
        public IntPtr reserved, desktop, title;
        public int x, y, width, height, cols, rows, fill, flags;
        public short show, reservedSize;
        public IntPtr reservedData, input, output, error, attributes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Capabilities {
        public IntPtr sid, capabilities;
        public int count, reserved;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Child {
        public IntPtr process, thread;
        public int pid, tid;
    }
    [DllImport("userenv.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int CreateAppContainerProfile(string name, string display, string desc, IntPtr caps, int count, out IntPtr sid);
    [DllImport("userenv.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int DeleteAppContainerProfile(string name);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job, int type, byte[] info, int size);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr bytes);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool UpdateProcThreadAttribute(IntPtr list, int flags, IntPtr key, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr process, IntPtr thread, bool inherit, int flags, IntPtr env, string cwd, ref Startup startup, out Child child);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int id);
    [DllImport("kernel32.dll")] static extern int WaitForSingleObject(IntPtr handle, int timeout);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out int code);

    static void Check(bool success, string action) {
        if (!success) throw new Win32Exception(Marshal.GetLastWin32Error(), action + " failed: " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
    }

    // One invocation per helper process. Its native handles live until it exits.
    public static int Run(string command) {
        // The helper owns the only job handle. Windows stops the whole tree
        // when the helper exits, even if the project spawned more processes.
        var host = Process.GetProcessById(int.Parse(Environment.GetEnvironmentVariable("WC_PARENT")));
        var job = CreateJobObject(IntPtr.Zero, null);
        Check(job != IntPtr.Zero, "Create job");
        var limits = new byte[IntPtr.Size == 8 ? 144 : 112];
        BitConverter.GetBytes(0x2000).CopyTo(limits, 16); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        Check(SetInformationJobObject(job, 9, limits, limits.Length), "Limit job lifetime");

        var cwd = Environment.CurrentDirectory;
        IntPtr sid;
        string name = "Wurstcase." + Guid.NewGuid().ToString("N");
        Marshal.ThrowExceptionForHR(CreateAppContainerProfile(name, name, name, IntPtr.Zero, 0, out sid));
        try { return Start(command, sid, cwd, job, host); }
        finally {
            CloseHandle(job);
            DeleteAppContainerProfile(name);
        }
    }

    static int Start(string command, IntPtr sid, string cwd, IntPtr job, Process host) {
        var folder = new DirectoryInfo(cwd);
        var acl = folder.GetAccessControl();
        acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid), FileSystemRights.Modify,
            InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        folder.SetAccessControl(acl);
        Environment.SetEnvironmentVariable("TEMP", cwd);
        Environment.SetEnvironmentVariable("TMP", cwd);
        Environment.SetEnvironmentVariable("USERPROFILE", cwd);
        Environment.SetEnvironmentVariable("LOCALAPPDATA", cwd);
        Environment.SetEnvironmentVariable("APPDATA", cwd);

        var runtime = Environment.GetEnvironmentVariable("WC_RUNTIME");
        Environment.SetEnvironmentVariable("PATH", runtime + ";" + Environment.SystemDirectory);
        // Node's test runner starts a process per file and talks to it through a named pipe.
        // An AppContainer cannot open that pipe and Node waits forever, so tests share one process.
        Environment.SetEnvironmentVariable("NODE_OPTIONS", "--test-isolation=none --preserve-symlinks --preserve-symlinks-main --require=\"" + Path.Combine(runtime, "paths.cjs").Replace('\\', '/') + "\"");
        Environment.SetEnvironmentVariable("npm_config_offline", "true");
        var caps = new Capabilities { sid = sid };
        var capabilities = Marshal.AllocHGlobal(Marshal.SizeOf(caps));
        Marshal.StructureToPtr(caps, capabilities, false);
        var bytes = IntPtr.Zero;
        InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref bytes);
        var info = new Startup {
            size = Marshal.SizeOf(typeof(Startup)), attributes = Marshal.AllocHGlobal(bytes),
            flags = 0x100, input = GetStdHandle(-10), output = GetStdHandle(-11), error = GetStdHandle(-12)
        };
        Check(InitializeProcThreadAttributeList(info.attributes, 2, 0, ref bytes), "Create attribute list");
        var jobs = Marshal.AllocHGlobal(IntPtr.Size);
        Marshal.WriteIntPtr(jobs, job);
        Check(UpdateProcThreadAttribute(info.attributes, 0, new IntPtr(0x2000D), jobs,
            new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero), "Set child job");
        Check(UpdateProcThreadAttribute(info.attributes, 0, new IntPtr(0x20009), capabilities,
            new IntPtr(Marshal.SizeOf(caps)), IntPtr.Zero, IntPtr.Zero), "Set AppContainer capabilities");
        var shell = Path.Combine(Environment.SystemDirectory, "cmd.exe");
        if (Environment.GetEnvironmentVariable("WC_SERVE") == "1") {
            var node = Path.Combine(runtime, "node.exe");
            var relay = new StringBuilder("node \"" + Path.Combine(runtime, "relay.mjs") + "\" inside");
            Child bridge;
            Check(CreateProcess(node, relay, IntPtr.Zero, IntPtr.Zero, true, 0x08080000,
                IntPtr.Zero, cwd, ref info, out bridge), "Start browser relay");
            info.input = IntPtr.Zero;
            info.output = info.error;
        }
        var line = new StringBuilder("\"" + shell + "\" /d /s /c \"" + command + "\"");
        Child child;
        Check(CreateProcess(shell, line, IntPtr.Zero, IntPtr.Zero, true, 0x08080000,
            IntPtr.Zero, cwd, ref info, out child), "Launch isolated command");
        // A cancelled or timed-out launcher must not leave the sandbox behind.
        int state;
        while ((state = WaitForSingleObject(child.process, 250)) == 258) {
            if (host.HasExited) return 125;
        }
        Check(state == 0, "Wait for isolated command");
        int code;
        Check(GetExitCodeProcess(child.process, out code), "Read exit status");
        return code;
    }
}
