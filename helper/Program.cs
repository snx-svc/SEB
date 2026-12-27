using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;

// Reads "scan" on stdin, writes one JSON array of suspicious windows per request.
uint own = uint.Parse(args[0]);
bool locked = false;
Native.HookProc hook = (code, w, l) =>
{
    if (code >= 0 && locked)
    {
        int vk = Marshal.ReadInt32(l), flags = Marshal.ReadInt32(l, 8);
        bool alt = (flags & 0x20) != 0, ctrl = (Native.GetAsyncKeyState(0x11) & 0x8000) != 0;
        if (vk is 0x5B or 0x5C || (alt && vk is 0x09 or 0x1B) || (ctrl && vk == 0x1B)) return 1;
    }
    return Native.CallNextHookEx(0, code, w, l);
};
new Thread(() =>
{
    Native.SetWindowsHookEx(13, hook, Native.GetModuleHandle(null), 0);
    while (Native.GetMessage(out _, 0, 0, 0) > 0) { }
}) { IsBackground = true }.Start();

while (Console.ReadLine() is { } cmd)
{
    if (cmd is "lock" or "unlock") locked = cmd == "lock";
    if (cmd != "scan") continue;
    var hits = new List<object>();
    bool ok = Native.EnumWindows((h, ignored) =>
    {
        if (!Native.IsWindowVisible(h)) return true;
        Native.GetWindowThreadProcessId(h, out uint pid);
        if (pid == own) return true;
        long ex = Native.GetWindowLongPtr(h, -20);
        bool hidden = Native.GetWindowDisplayAffinity(h, out uint aff) && aff != 0;
        bool topmost = (ex & 0x8) != 0;
        bool clickThrough = (ex & 0x20) != 0;
        bool faint = (ex & 0x80000) != 0 && Native.GetLayeredWindowAttributes(h, out _, out byte a, out uint f) && (f & 2) != 0 && a < 100;
        if (!hidden && !(topmost && (clickThrough || faint))) return true;
        string name = "unknown";
        try { using var p = Process.GetProcessById((int)pid); name = p.ProcessName; } catch { }
        if (name is "explorer" or "TextInputHost") return true;
        hits.Add(new { pid, name, reason = hidden ? "hidden-from-capture" : "transparent-overlay" });
        return true;
    }, 0);
    Console.WriteLine(ok ? JsonSerializer.Serialize(hits) : "null");
}

static class Native
{
    public delegate nint HookProc(int code, nint w, nint l);
    [DllImport("user32.dll")] public static extern nint SetWindowsHookEx(int id, HookProc p, nint mod, uint thread);
    [DllImport("user32.dll")] public static extern nint CallNextHookEx(nint h, int code, nint w, nint l);
    [DllImport("user32.dll")] public static extern int GetMessage(out Msg m, nint h, uint min, uint max);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern nint GetModuleHandle(string? name);
    [StructLayout(LayoutKind.Sequential)] public struct Msg { public nint h; public uint m; public nint w, l; public uint t; public int x, y; }
    public delegate bool EnumProc(nint h, nint l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, nint l);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(nint h);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(nint h, out uint pid);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern nint GetWindowLongPtr(nint h, int i);
    [DllImport("user32.dll")] public static extern bool GetWindowDisplayAffinity(nint h, out uint affinity);
    [DllImport("user32.dll")] public static extern bool GetLayeredWindowAttributes(nint h, out uint key, out byte alpha, out uint flags);
}
