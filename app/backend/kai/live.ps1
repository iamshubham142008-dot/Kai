$ErrorActionPreference = 'Stop'

$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$writer.AutoFlush = $true

try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase, System.Web.Extensions
  $references = @(
    'System.dll'
    [System.Windows.Automation.AutomationElement].Assembly.Location
    [System.Windows.Automation.ControlType].Assembly.Location
    [System.Windows.Point].Assembly.Location
    [System.Web.Script.Serialization.JavaScriptSerializer].Assembly.Location
  )
  Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;

public sealed class KaiLive
{
    private const int MaxControls = 200;
    private const int MaxVisited = 650;
    private const int MaxText = 2000;
    private const uint KeyExtended = 0x0001;
    private const uint KeyUp = 0x0002;
    private const uint KeyUnicode = 0x0004;
    private const uint MouseDown = 0x0002;
    private const uint MouseUp = 0x0004;
    private const uint MouseWheel = 0x0800;

    private static readonly TreeWalker Walker = TreeWalker.ControlViewWalker;
    private static readonly TreeWalker RawWalker = TreeWalker.RawViewWalker;
    private static readonly Dictionary<string, ushort> Keys = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase)
    {
        { "Enter", 0x0D }, { "Tab", 0x09 }, { "Backspace", 0x08 }, { "Delete", 0x2E },
        { "Space", 0x20 }, { "Home", 0x24 }, { "End", 0x23 }, { "PageUp", 0x21 },
        { "PageDown", 0x22 }, { "ArrowUp", 0x26 }, { "ArrowDown", 0x28 },
        { "ArrowLeft", 0x25 }, { "ArrowRight", 0x27 }
    };

    private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 524288, RecursionLimit = 12 };
    private IntPtr observedWindow;
    private uint observedProcess;
    private Bounds observedBounds;
    private long nextId;
    private Dictionary<string, Control> previousByRuntimeId = new Dictionary<string, Control>();
    private Dictionary<string, Control> controls = new Dictionary<string, Control>();

    private sealed class Control
    {
        internal string Id;
        internal string Name;
        internal string Role;
        internal string RuntimeId;
        internal string[] Actions;
        internal AutomationElement Element;
    }

    private sealed class RequestError : Exception
    {
        internal RequestError(string message) : base(message) {}
    }

    public KaiLive()
    {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); }
        catch (EntryPointNotFoundException) { SetProcessDPIAware(); }
    }

    public string Run(string line)
    {
        try
        {
            if (line.Length > 32768)
                throw new RequestError("Request is too large.");
            Dictionary<string, object> request;
            try { request = json.Deserialize<Dictionary<string, object>>(line); }
            catch (ArgumentException) { throw new RequestError("Invalid JSON request."); }
            catch (InvalidOperationException) { throw new RequestError("Invalid JSON request."); }
            if (request == null)
                throw new RequestError("Invalid JSON request.");

            string op = StringArg(request, "op");
            IntPtr window = WindowArg(request);
            uint process = WindowProcess(window);
            if (window == observedWindow && process != observedProcess)
                throw new RequestError("The selected window changed.");

            if (op == "observe")
                return json.Serialize(Observe(window, process));

            if (op != "focus" && op != "click" && op != "type" && op != "key" &&
                op != "invoke" && op != "setValue" && op != "scroll")
                throw new RequestError("Unsupported live operation.");
            if (window != observedWindow)
                throw new RequestError("Observe the selected window first.");

            if (op == "focus")
                Focus(window, process, OptionalOwnerPid(request));
            else
            {
                RequireForeground(window);
                switch (op)
                {
                    case "click":
                        MouseAt(window, CoordinateArg(request, "x"), CoordinateArg(request, "y"), 0);
                        break;
                    case "type":
                        TypeText(window, TextArg(request, false));
                        break;
                    case "key":
                        SendKey(window, StringArg(request, "key"));
                        break;
                    case "invoke":
                        Invoke(window, GetControl(window, request, op));
                        break;
                    case "setValue":
                        SetValue(window, GetControl(window, request, op), TextArg(request, true));
                        break;
                    case "scroll":
                        Scroll(window, request);
                        break;
                }
            }
            return "{\"ok\":true}";
        }
        catch (RequestError error)
        {
            return json.Serialize(new { ok = false, error = error.Message });
        }
        catch (ElementNotAvailableException)
        {
            return "{\"ok\":false,\"error\":\"The selected control is no longer available.\"}";
        }
        catch (Exception)
        {
            return "{\"ok\":false,\"error\":\"Windows could not complete the live operation.\"}";
        }
    }

    private object Observe(IntPtr window, uint process)
    {
        Bounds bounds = WindowBounds(window);
        AutomationElement root = AutomationElement.FromHandle(window);
        CacheRequest cache = ObservationCache();
        var listed = new List<object>();
        var current = new Dictionary<string, Control>();
        var byRuntimeId = new Dictionary<string, Control>();
        var pending = new Queue<AutomationElement>();
        var elapsed = Stopwatch.StartNew();
        pending.Enqueue(root.GetUpdatedCache(cache));

        int visited = 0;
        while (pending.Count > 0 && visited < MaxVisited && listed.Count < MaxControls && elapsed.ElapsedMilliseconds < 1900)
        {
            AutomationElement element = pending.Dequeue();
            visited++;
            try
            {
                if (CacheFlag(element, AutomationElement.IsPasswordProperty))
                    continue;

                if (visited > 1 || CacheFlag(element, ScrollPattern.VerticallyScrollableProperty))
                {
                    object entry = ObserveControl(element, window, bounds, current, byRuntimeId);
                    if (entry != null)
                        listed.Add(entry);
                }

                for (AutomationElement child = Walker.GetFirstChild(element, cache);
                     child != null && visited + pending.Count < MaxVisited && elapsed.ElapsedMilliseconds < 1900;
                     child = Walker.GetNextSibling(child, cache))
                    pending.Enqueue(child);
            }
            catch (ElementNotAvailableException) {}
        }

        if (WindowProcess(window) != process)
            throw new RequestError("The selected window changed.");
        var title = new StringBuilder(1024);
        GetWindowText(window, title, title.Capacity);
        string processName;
        using (Process target = Process.GetProcessById(checked((int)process)))
            processName = target.ProcessName;

        observedWindow = window;
        observedProcess = process;
        observedBounds = bounds;
        controls = current;
        previousByRuntimeId = byRuntimeId;
        return new
        {
            ok = true, title = title.ToString(), controls = listed, width = bounds.Width, height = bounds.Height,
            pid = process, processName = processName, foreground = GetForegroundWindow() == window
        };
    }

    private static CacheRequest ObservationCache()
    {
        var request = new CacheRequest();
        request.TreeFilter = Automation.ControlViewCondition;
        request.Add(AutomationElement.NameProperty);
        request.Add(AutomationElement.ControlTypeProperty);
        request.Add(AutomationElement.BoundingRectangleProperty);
        request.Add(AutomationElement.IsPasswordProperty);
        request.Add(AutomationElement.IsOffscreenProperty);
        request.Add(AutomationElement.IsEnabledProperty);
        request.Add(AutomationElement.HasKeyboardFocusProperty);
        request.Add(AutomationElement.IsInvokePatternAvailableProperty);
        request.Add(AutomationElement.IsValuePatternAvailableProperty);
        request.Add(ValuePattern.IsReadOnlyProperty);
        request.Add(ScrollPattern.VerticallyScrollableProperty);
        return request;
    }

    private object ObserveControl(AutomationElement element, IntPtr window, Bounds bounds,
                                  Dictionary<string, Control> current, Dictionary<string, Control> byRuntimeId)
    {
        if (CacheFlag(element, AutomationElement.IsOffscreenProperty))
            return null;
        Rect rect = element.Cached.BoundingRectangle;
        if (rect.IsEmpty || !IsFinite(rect.Left) || !IsFinite(rect.Right) ||
            !IsFinite(rect.Top) || !IsFinite(rect.Bottom))
            return null;

        double left = Math.Max(rect.Left, bounds.Left);
        double right = Math.Min(rect.Right, bounds.Right);
        double top = Math.Max(rect.Top, bounds.Top);
        double bottom = Math.Min(rect.Bottom, bounds.Bottom);
        if (left >= right || top >= bottom)
            return null;

        var actions = new List<string>();
        if (CacheFlag(element, AutomationElement.IsEnabledProperty))
        {
            if (CacheFlag(element, AutomationElement.IsInvokePatternAvailableProperty))
                actions.Add("invoke");
            if (CacheFlag(element, AutomationElement.IsValuePatternAvailableProperty) &&
                object.Equals(element.GetCachedPropertyValue(ValuePattern.IsReadOnlyProperty, true), false))
                actions.Add("setValue");
            if (CacheFlag(element, ScrollPattern.VerticallyScrollableProperty))
                actions.Add("scroll");
        }

        string name = element.Cached.Name;
        if (string.IsNullOrWhiteSpace(name) && actions.Count == 0)
            return null;

        string runtimeId = string.Join(".", element.GetRuntimeId());
        if (byRuntimeId.ContainsKey(runtimeId))
            return null;

        string role = Role(element.Cached.ControlType);
        Control old;
        string id = window == observedWindow && previousByRuntimeId.TryGetValue(runtimeId, out old) &&
                    old.Name == name && old.Role == role
            ? old.Id : "c" + (++nextId).ToString(CultureInfo.InvariantCulture);
        var control = new Control
        {
            Id = id, Name = name, Role = role, RuntimeId = runtimeId,
            Actions = actions.ToArray(), Element = element
        };
        byRuntimeId.Add(runtimeId, control);
        current.Add(id, control);
        return new
        {
            id = id, name = name.Length > 240 ? name.Substring(0, 240) : name, role = role,
            actions = control.Actions, focused = CacheFlag(element, AutomationElement.HasKeyboardFocusProperty),
            x = Math.Round((left + (right - left) / 2 - bounds.Left) / bounds.Width, 5),
            y = Math.Round((top + (bottom - top) / 2 - bounds.Top) / bounds.Height, 5)
        };
    }

    private static bool CacheFlag(AutomationElement element, AutomationProperty property)
    {
        return object.Equals(element.GetCachedPropertyValue(property, true), true);
    }

    private static string Role(ControlType type)
    {
        return type.ProgrammaticName.Substring("ControlType.".Length).ToLowerInvariant();
    }

    private static void Focus(IntPtr window, uint process, uint ownerPid)
    {
        IntPtr foreground = GetForegroundWindow();
        if (foreground == window)
            return;
        uint foregroundProcess;
        uint foregroundThread = GetWindowThreadProcessId(foreground, out foregroundProcess);
        if (ownerPid != 0 && (foregroundThread == 0 || foregroundProcess != ownerPid))
            throw new RequestError("The approval window lost focus before the selected window could be restored.");
        if (IsIconic(window))
            ShowWindowAsync(window, 9);
        SetForegroundWindow(window);
        WaitForForeground(window);

        if (ownerPid != 0 && GetForegroundWindow() == foreground)
        {
            RequireIdleModifiers();
            uint thread = GetCurrentThreadId();
            if (AttachThreadInput(thread, foregroundThread, true))
            {
                try
                {
                    if (GetForegroundWindow() == foreground && WindowProcess(window) == process)
                        SetForegroundWindow(window);
                }
                finally { AttachThreadInput(thread, foregroundThread, false); }
            }
            WaitForForeground(window);
        }
        RequireForeground(window);
        if (WindowProcess(window) != process)
            throw new RequestError("The selected window changed.");
    }

    private static void WaitForForeground(IntPtr window)
    {
        for (int attempt = 0; attempt < 6 && GetForegroundWindow() != window; attempt++)
            Thread.Sleep(40);
    }

    private static void RequireForeground(IntPtr window)
    {
        if (GetForegroundWindow() != window)
            throw new RequestError("The selected window must be in the foreground.");
    }

    private Control GetControl(IntPtr window, Dictionary<string, object> request, string action)
    {
        Control control;
        if (!controls.TryGetValue(StringArg(request, "id"), out control))
            throw new RequestError("The control is stale. Observe the window again.");
        if (Array.IndexOf(control.Actions, action) < 0)
            throw new RequestError("The control does not support this action.");

        AutomationElement element = control.Element;
        AutomationElement.AutomationElementInformation info = element.Current;
        if (info.Name != control.Name || Role(info.ControlType) != control.Role || info.IsOffscreen ||
            string.Join(".", element.GetRuntimeId()) != control.RuntimeId)
            throw new RequestError("The control changed. Observe the window again.");
        if (!info.IsEnabled)
            throw new RequestError("The control is disabled.");
        RequireUnprotected(window, element);
        return control;
    }

    private static void RequireUnprotected(IntPtr window, AutomationElement element)
    {
        AutomationElement root = AutomationElement.FromHandle(window);
        for (int depth = 0; element != null && depth < 128; depth++, element = RawWalker.GetParent(element))
        {
            if (element.Current.IsPassword)
                throw new RequestError("Live input is unavailable on password fields.");
            if (Automation.Compare(root, element))
                return;
        }
        throw new RequestError("The input target could not be verified in the selected window.");
    }

    private static void Invoke(IntPtr window, Control control)
    {
        object pattern;
        if (!control.Element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
            throw new RequestError("The control can no longer be invoked.");
        RequireForeground(window);
        ((InvokePattern)pattern).Invoke();
    }

    private static void SetValue(IntPtr window, Control control, string text)
    {
        object pattern;
        if (!control.Element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern) ||
            ((ValuePattern)pattern).Current.IsReadOnly)
            throw new RequestError("The control can no longer be edited.");
        RequireForeground(window);
        ((ValuePattern)pattern).SetValue(text);
    }

    private void Scroll(IntPtr window, Dictionary<string, object> request)
    {
        string direction = StringArg(request, "direction");
        if (direction != "up" && direction != "down")
            throw new RequestError("Scroll direction must be up or down.");
        bool up = direction == "up";
        if (!request.ContainsKey("id"))
        {
            MouseAt(window, 0.5, 0.5, up ? 120 : -120);
            return;
        }

        Control control = GetControl(window, request, "scroll");
        object pattern;
        if (!control.Element.TryGetCurrentPattern(ScrollPattern.Pattern, out pattern) ||
            !((ScrollPattern)pattern).Current.VerticallyScrollable)
            throw new RequestError("The control can no longer scroll.");
        RequireForeground(window);
        ((ScrollPattern)pattern).Scroll(ScrollAmount.NoAmount, up ? ScrollAmount.SmallDecrement : ScrollAmount.SmallIncrement);
    }

    private void MouseAt(IntPtr window, double x, double y, int wheel)
    {
        Bounds bounds = WindowBounds(window);
        if (bounds.Width != observedBounds.Width || bounds.Height != observedBounds.Height)
            throw new RequestError("The window was resized. Observe it again.");
        var point = new NativePoint
        {
            X = bounds.Left + (int)Math.Round(x * (bounds.Width - 1)),
            Y = bounds.Top + (int)Math.Round(y * (bounds.Height - 1))
        };
        if (GetAncestor(WindowFromPoint(point), 2) != window)
            throw new RequestError("That point is covered or outside the selected window.");
        RequireUnprotected(window, AutomationElement.FromPoint(new Point(point.X, point.Y)));
        RequireIdleModifiers();
        if (KeyHeld(0x01) || KeyHeld(0x02) || KeyHeld(0x04))
            throw new RequestError("Release the held mouse button before live input.");
        RequireForeground(window);
        if (!SetCursorPos(point.X, point.Y))
            throw new RequestError("Windows could not move the pointer.");
        if (GetAncestor(WindowFromPoint(point), 2) != window)
            throw new RequestError("That point is covered or outside the selected window.");
        RequireForeground(window);
        Input[] inputs = wheel == 0
            ? new[] { MouseEvent(MouseDown, 0), MouseEvent(MouseUp, 0) }
            : new[] { MouseEvent(MouseWheel, wheel) };
        Send(inputs);
    }

    private static void TypeText(IntPtr window, string text)
    {
        RequireUnprotected(window, AutomationElement.FocusedElement);
        RequireIdleModifiers();
        var inputs = new Input[text.Length * 2];
        for (int i = 0; i < text.Length; i++)
        {
            inputs[2 * i] = KeyboardEvent(0, text[i], KeyUnicode);
            inputs[2 * i + 1] = KeyboardEvent(0, text[i], KeyUnicode | KeyUp);
        }
        RequireForeground(window);
        Send(inputs);
    }

    private static void SendKey(IntPtr window, string key)
    {
        bool shiftTab = string.Equals(key, "Shift+Tab", StringComparison.OrdinalIgnoreCase);
        ushort vk;
        if (shiftTab)
            vk = Keys["Tab"];
        else if (!Keys.TryGetValue(key, out vk))
            throw new RequestError("Unsupported live navigation key.");

        RequireUnprotected(window, AutomationElement.FocusedElement);
        RequireIdleModifiers();
        uint flags = vk >= 0x21 && vk <= 0x2E ? KeyExtended : 0;
        var down = KeyboardEvent(vk, 0, flags);
        var up = KeyboardEvent(vk, 0, flags | KeyUp);
        Input[] inputs = shiftTab
            ? new[] { KeyboardEvent(0x10, 0, 0), down, up, KeyboardEvent(0x10, 0, KeyUp) }
            : new[] { down, up };
        RequireForeground(window);
        Send(inputs);
    }

    private static void RequireIdleModifiers()
    {
        if (KeyHeld(0x10) || KeyHeld(0x11) || KeyHeld(0x12) || KeyHeld(0x5B) || KeyHeld(0x5C))
            throw new RequestError("Release held modifier keys before live input.");
    }

    private static bool KeyHeld(int key)
    {
        return (GetAsyncKeyState(key) & 0x8000) != 0;
    }

    private static void Send(Input[] inputs)
    {
        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Input))) != inputs.Length)
            throw new RequestError("Windows could not deliver all live input.");
    }

    private static Input KeyboardEvent(ushort key, ushort scan, uint flags)
    {
        return new Input { Type = 1, Data = new InputData
        {
            Keyboard = new KeyboardInput { VirtualKey = key, Scan = scan, Flags = flags }
        } };
    }

    private static Input MouseEvent(uint flags, int data)
    {
        return new Input { Type = 0, Data = new InputData
        {
            Mouse = new MouseInput { Flags = flags, Data = unchecked((uint)data) }
        } };
    }

    private static uint WindowProcess(IntPtr window)
    {
        uint process;
        if (!IsWindow(window) || !IsWindowVisible(window) || GetAncestor(window, 2) != window ||
            GetWindowThreadProcessId(window, out process) == 0 || process == 0)
            throw new RequestError("The selected window is no longer available.");
        return process;
    }

    private static Bounds WindowBounds(IntPtr window)
    {
        Bounds bounds;
        if (DwmGetWindowAttribute(window, 9, out bounds, Marshal.SizeOf(typeof(Bounds))) != 0 &&
            !GetWindowRect(window, out bounds))
            throw new RequestError("The selected window bounds are unavailable.");
        if (bounds.Width < 1 || bounds.Height < 1)
            throw new RequestError("The selected window has no visible bounds.");
        return bounds;
    }

    private static IntPtr WindowArg(Dictionary<string, object> request)
    {
        long value;
        if (!long.TryParse(StringArg(request, "hwnd"), NumberStyles.None, CultureInfo.InvariantCulture, out value) ||
            value <= 0 || (IntPtr.Size == 4 && value > int.MaxValue))
            throw new RequestError("Invalid window handle.");
        return new IntPtr(value);
    }

    private static uint OptionalOwnerPid(Dictionary<string, object> request)
    {
        object value;
        if (!request.TryGetValue("ownerPid", out value))
            return 0;
        if (!(value is int) || (int)value <= 0)
            throw new RequestError("Invalid approval owner process.");
        return (uint)(int)value;
    }

    private static string StringArg(Dictionary<string, object> request, string name)
    {
        object value;
        if (!request.TryGetValue(name, out value) || !(value is string))
            throw new RequestError("Invalid " + name + " argument.");
        return (string)value;
    }

    private static string TextArg(Dictionary<string, object> request, bool allowEmpty)
    {
        string text = StringArg(request, "text");
        if (text.Length == 0 && !allowEmpty)
            throw new RequestError("Enter text for live typing.");
        if (text.Length > MaxText || text.IndexOf('\0') >= 0)
            throw new RequestError("Live text cannot contain NUL or exceed 2000 characters.");
        return text;
    }

    private static double CoordinateArg(Dictionary<string, object> request, string name)
    {
        object value;
        if (!request.TryGetValue(name, out value) ||
            !(value is int || value is long || value is decimal || value is double))
            throw new RequestError("Invalid normalized coordinate.");
        double coordinate = Convert.ToDouble(value, CultureInfo.InvariantCulture);
        if (!IsFinite(coordinate) || coordinate < 0 || coordinate > 1)
            throw new RequestError("Coordinates must be between zero and one.");
        return coordinate;
    }

    private static bool IsFinite(double value)
    {
        return !double.IsNaN(value) && !double.IsInfinity(value);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Bounds
    {
        internal int Left, Top, Right, Bottom;
        internal int Width { get { return Right - Left; } }
        internal int Height { get { return Bottom - Top; } }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint
    {
        internal int X, Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Input
    {
        internal uint Type;
        internal InputData Data;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputData
    {
        [FieldOffset(0)] internal KeyboardInput Keyboard;
        [FieldOffset(0)] internal MouseInput Mouse;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KeyboardInput
    {
        internal ushort VirtualKey, Scan;
        internal uint Flags, Time;
        internal UIntPtr ExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput
    {
        internal int X, Y;
        internal uint Data, Flags, Time;
        internal UIntPtr ExtraInfo;
    }

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint thread, uint otherThread, bool attach);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Bounds bounds);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(NativePoint point);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, uint attribute, out Bounds bounds, int size);
}
'@
  $helper = New-Object KaiLive
} catch {
  $helper = $null
}

while ($null -ne ($line = $reader.ReadLine())) {
  if ($null -eq $helper) {
    $writer.WriteLine('{"ok":false,"error":"Windows UI Automation could not start."}')
  } else {
    $writer.WriteLine($helper.Run($line))
  }
}
