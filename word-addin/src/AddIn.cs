using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: ComVisible(false)]
namespace LineLetter
{
    [ComVisible(true), Guid("B65AD801-ABAF-11D0-BB8B-00A0C90F2744"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    public interface IOfficeAddIn
    {
        [DispId(1)] void OnConnection([MarshalAs(UnmanagedType.IDispatch)] object application, int mode, [MarshalAs(UnmanagedType.IDispatch)] object instance, [In, MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(2)] void OnDisconnection(int mode, [In, MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(3)] void OnAddInsUpdate([In, MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(4)] void OnStartupComplete([In, MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(5)] void OnBeginShutdown([In, MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
    }

    [ComVisible(true), Guid("000C0396-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    public interface IRibbonExtensibility
    {
        [DispId(1)] [return: MarshalAs(UnmanagedType.BStr)] string GetCustomUI([MarshalAs(UnmanagedType.BStr)] string ribbonId);
    }

    [ComImport, Guid("000C033D-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    public interface ITaskPaneFactory
    {
        [DispId(1)] [return: MarshalAs(UnmanagedType.IDispatch)]
        object CreateCTP([MarshalAs(UnmanagedType.BStr)] string progId, [MarshalAs(UnmanagedType.BStr)] string title,
            [MarshalAs(UnmanagedType.Struct)] object window);
    }

    [ComVisible(true), Guid("000C033E-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    public interface ITaskPaneConsumer
    {
        [DispId(1)] void CTPFactoryAvailable([MarshalAs(UnmanagedType.Interface)] ITaskPaneFactory factory);
    }

    [ComVisible(true), Guid("796986B0-FC7A-4FE9-AFC3-7F531FDDB982"), InterfaceType(ComInterfaceType.InterfaceIsIDispatch)]
    public interface ILineLetterRibbon
    {
        [DispId(2)] void OpenReview([MarshalAs(UnmanagedType.IDispatch)] object control);
        [DispId(3)] void OpenNiqqud([MarshalAs(UnmanagedType.IDispatch)] object control);
        [DispId(4)] void OpenRhyme([MarshalAs(UnmanagedType.IDispatch)] object control);
        [DispId(5)] void OpenRhythm([MarshalAs(UnmanagedType.IDispatch)] object control);
        [DispId(6)] void LoadRibbon([MarshalAs(UnmanagedType.IDispatch)] object ribbon);
        [DispId(7)] [return: MarshalAs(UnmanagedType.VariantBool)]
        bool AutoPressed([MarshalAs(UnmanagedType.IDispatch)] object control);
        [DispId(8)] void ToggleAuto([MarshalAs(UnmanagedType.IDispatch)] object control, [MarshalAs(UnmanagedType.VariantBool)] bool pressed);
        [DispId(9)] [return: MarshalAs(UnmanagedType.VariantBool)]
        bool ShowContextNiqqud([MarshalAs(UnmanagedType.IDispatch)] object control);
        [DispId(10)] void OpenContextNiqqud([MarshalAs(UnmanagedType.IDispatch)] object control);
    }

    [ComVisible(true), Guid("765B3DEC-93F0-470E-996E-699856050B54"), ProgId("LineLetter.WordOffline"),
        ClassInterface(ClassInterfaceType.None), ComDefaultInterface(typeof(ILineLetterRibbon))]
    public sealed class AddIn : IOfficeAddIn, IRibbonExtensibility, ILineLetterRibbon, ITaskPaneConsumer
    {
        internal static readonly string Home = Path.GetDirectoryName(typeof(AddIn).Assembly.Location);
        private static readonly Guid WordEvents = new Guid("00020A01-0000-0000-C000-000000000046");
        private static readonly string[] ContextCommands = {"LLContextNiqqud", "LLTableNiqqud", "LLSpellingNiqqud"};
        private delegate void RightClickHandler(object selection, ref bool cancel);
        private RightClickHandler rightClickHandler;
        private object word;
        private object ribbon;
        private object contextRange;
        private ITaskPaneFactory factory;
        private readonly Dictionary<int, DockedPane> panes = new Dictionary<int, DockedPane>();
        private Form background;
        private WritingPane backgroundEngine;
        private bool autoEnabled;
        private readonly Timer autoTimer = new Timer { Interval = 350 };
        private sealed class DockedPane
        {
            public dynamic TaskPane;
            public WritingPane Control;
        }

        public AddIn() { autoTimer.Tick += (sender, args) => { if (backgroundEngine != null) backgroundEngine.PollAuto(); }; }
        public void OnConnection(object application, int mode, object instance, ref Array custom)
        {
            word = application;
            rightClickHandler = BeforeRightClick;
            try { ComEventsHelper.Combine(word, WordEvents, 13, rightClickHandler); }
            catch (COMException) { rightClickHandler = null; }
        }
        public void OnDisconnection(int mode, ref Array custom)
        {
            Close();
            if (rightClickHandler != null && word != null)
            {
                try { ComEventsHelper.Remove(word, WordEvents, 13, rightClickHandler); }
                catch (COMException) {}
            }
            rightClickHandler = null;
            word = null;
            ribbon = null;
            factory = null;
        }
        public void OnAddInsUpdate(ref Array custom) {}
        public void OnStartupComplete(ref Array custom) {}
        public void OnBeginShutdown(ref Array custom) { Close(); }
        public void CTPFactoryAvailable(ITaskPaneFactory value) { factory = value; }
        public string GetCustomUI(string ribbonId) { return File.ReadAllText(Path.Combine(Home, "Ribbon.xml")); }
        public void LoadRibbon(object value) { ribbon = value; }
        public void OpenReview(object control) { Show("review"); }
        public void OpenNiqqud(object control) { Show("niqqud"); }
        public void OpenRhyme(object control) { Show("rhyme"); }
        public void OpenRhythm(object control) { Show("rhythm"); }

        public bool AutoPressed(object control) { return autoEnabled; }
        public void ToggleAuto(object control, bool pressed)
        {
            if (!pressed) { StopAuto(); return; }
            if (autoEnabled) return;
            try
            {
                autoEnabled = true;
                background = new Form { ShowInTaskbar = false, Width = 400, Height = 400 };
                backgroundEngine = new WritingPane { Dock = DockStyle.Fill };
                background.Controls.Add(backgroundEngine);
                // Create a parent HWND for WebView2 without showing a top-level window.
                var handle = background.Handle;
                backgroundEngine.Attach(word, "background", null, StopAuto);
                autoTimer.Start();
            }
            catch (Exception ex) { StopAuto(); ShowError(ex); }
        }
        private void StopAuto()
        {
            autoEnabled = false;
            autoTimer.Stop();
            if (background != null) background.Dispose();
            background = null;
            backgroundEngine = null;
            Invalidate("LLAutoNiqqud");
        }
        private void Close()
        {
            StopAuto();
            foreach (var pane in panes.Values)
            {
                try { pane.TaskPane.Delete(); } catch (COMException) {}
            }
            panes.Clear();
            contextRange = null;
        }
        private void Invalidate(string id)
        {
            if (ribbon == null) return;
            try { ((dynamic)ribbon).InvalidateControl(id); } catch (COMException) {}
        }
        private void BeforeRightClick(object selection, ref bool cancel)
        {
            contextRange = FindContextWord(selection);
            foreach (string id in ContextCommands) Invalidate(id);
        }
        private object FindContextWord(dynamic selection)
        {
            try
            {
                dynamic range = selection.Range;
                if (range.Start == range.End)
                {
                    var mouse = Cursor.Position;
                    dynamic hit = ((dynamic)word).ActiveWindow.RangeFromPoint(mouse.X, mouse.Y);
                    if (hit != null) range = hit;
                }
                return WritingPane.HebrewWordRange(range);
            }
            catch (Exception) { return null; }
        }
        public bool ShowContextNiqqud(object control)
        {
            if (rightClickHandler != null) return contextRange != null;
            try { return FindContextWord(((dynamic)word).Selection) != null; }
            catch (Exception) { return false; }
        }
        public void OpenContextNiqqud(object control)
        {
            try
            {
                object range = rightClickHandler != null ? contextRange : FindContextWord(((dynamic)word).Selection);
                if (range != null) Show("niqqud", range);
            }
            catch (Exception ex) { ShowError(ex); }
        }
        private void Show(string mode, object wordRange = null)
        {
            try
            {
                dynamic window = ((dynamic)word).ActiveWindow;
                if (window == null) throw new InvalidOperationException("Open a Word document first.");
                if (factory == null) throw new InvalidOperationException("Word did not make docked task panes available.");
                int handle = window.Hwnd;
                DockedPane entry;
                if (!panes.TryGetValue(handle, out entry) || entry.Control.IsDisposed)
                {
                    dynamic pane = factory.CreateCTP("LineLetter.WritingPane", "Line & Letter", window);
                    try
                    {
                        var control = (WritingPane)pane.ContentControl;
                        pane.DockPosition = 2; // msoCTPDockPositionRight
                        pane.DockPositionRestrict = 1; // msoCTPDockPositionRestrictNoChange
                        pane.Width = 355;
                        entry = new DockedPane { TaskPane = pane, Control = control };
                        panes[handle] = entry;
                    }
                    catch { pane.Delete(); throw; }
                }
                entry.TaskPane.Visible = true;
                entry.Control.Attach(word, mode, wordRange, null);
            }
            catch (Exception ex) { ShowError(ex); }
        }
        private static void ShowError(Exception ex)
        {
            MessageBox.Show(ex.Message, "Line & Letter", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    [ComVisible(true), Guid("A3B20E13-0BC8-4F38-8462-1BEDD9406B78"), ProgId("LineLetter.WritingPane"),
        ClassInterface(ClassInterfaceType.AutoDispatch)]
    public sealed class WritingPane : UserControl
    {
        private const string Page = "https://line-letter-assets.example/pane.html";
        private readonly WebView2 view = new WebView2();
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
        private object word;
        private object contextWord;
        private object baseline;
        private bool initialized;
        private bool loaded;
        private Action startupFailed;
        private readonly Dictionary<string, object> ranges = new Dictionary<string, object>();
        private readonly Queue<string> autoRanges = new Queue<string>();
        private string mode;
        private string autoId;
        private int sequence;
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibrary(string fileName);
        public WritingPane()
        {
            view.Dock = DockStyle.Fill;
            Controls.Add(view);
        }
        internal void Attach(object app, string requestedMode, object targetWord, Action onFailure)
        {
            word = app;
            mode = requestedMode;
            contextWord = targetWord;
            startupFailed = onFailure;
            if (initialized) { Present(); return; }
            initialized = true;
            if (mode == "background")
            {
                try { baseline = Scope("auto"); } catch (Exception) {}
            }
            var handle = view.Handle;
            Initialize();
        }
        private async void Initialize()
        {
            try
            {
                string architecture = Environment.Is64BitProcess ?
                    (Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") == "ARM64" ? "arm64" : "x64") : "x86";
                if (LoadLibrary(Path.Combine(AddIn.Home, architecture, "WebView2Loader.dll")) == IntPtr.Zero)
                    throw new InvalidOperationException("The WebView2 loader could not start.");
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LineAndLetterOffline", "Browser");
                var env = await CoreWebView2Environment.CreateAsync(null, folder);
                if (IsDisposed) return;
                await view.EnsureCoreWebView2Async(env);
                if (IsDisposed) return;
                var browser = view.CoreWebView2;
                browser.Settings.AreHostObjectsAllowed = false;
                browser.Settings.AreDevToolsEnabled = false;
                browser.Settings.AreDefaultContextMenusEnabled = false;
                browser.SetVirtualHostNameToFolderMapping("line-letter-assets.example", Path.Combine(AddIn.Home, "web"), CoreWebView2HostResourceAccessKind.Deny);
                browser.NavigationStarting += (s, e) => { if (!IsPage(e.Uri)) e.Cancel = true; };
                browser.NewWindowRequested += (s, e) => { e.Handled = true; };
                browser.WebMessageReceived += Receive;
                browser.NavigationCompleted += (s, e) => { if (e.IsSuccess) { loaded = true; Present(); } };
                browser.Navigate(Page + "?mode=" + mode);
            }
            catch (Exception ex)
            {
                if (!IsDisposed) MessageBox.Show(this, "Could not open the writing panel. Microsoft Edge WebView2 Runtime is required.\n\n" + ex.Message, "Line & Letter");
                if (startupFailed != null) startupFailed();
            }
        }
        private static bool IsPage(string uri)
        {
            return uri == Page || uri.StartsWith(Page + "?", StringComparison.Ordinal);
        }
        private async void Present()
        {
            if (!loaded || IsDisposed) return;
            try
            {
                if (mode == "background")
                {
                    if (baseline != null) await view.ExecuteScriptAsync("window.setAutoBaseline?.(" + json.Serialize(baseline) + ")");
                    baseline = null;
                    return;
                }
                await view.ExecuteScriptAsync("window.switchWritingMode?.(" + json.Serialize(mode) + "," +
                    (contextWord != null ? "true" : "false") + ")");
            }
            catch (InvalidOperationException) {}
        }
        internal async void PollAuto()
        {
            if (!loaded || Disposing || IsDisposed) return;
            try { await view.ExecuteScriptAsync("window.pollAutoNiqqud?.()"); }
            catch (InvalidOperationException) {}
        }
        internal static object HebrewWordRange(dynamic source)
        {
            if (source == null) return null;
            dynamic range = source.Duplicate;
            if (range.Start == range.End) range.Expand(2); // wdWord
            string text = (string)range.Text ?? "";
            var match = Regex.Match(text, @"^[\s\p{P}]*([\u05D0-\u05EA][\u05D0-\u05EA\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]*)(?=[\s\p{P}]*$)");
            if (!match.Success) return null;
            int origin = range.Start;
            range.SetRange(origin + match.Groups[1].Index, origin + match.Groups[1].Index + match.Groups[1].Length);
            return (string)range.Text == match.Groups[1].Value ? range : null;
        }
        private void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!IsPage(e.Source) || IsDisposed) return;
            object id = null;
            object response;
            try
            {
                var request = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
                id = request["id"];
                string action = (string)request["action"];
                object value;
                if (action == "scope") value = Scope((string)request["slot"]);
                else if (action == "apply") value = Apply(request);
                else throw new InvalidOperationException("Unknown writing command.");
                response = new { id, value };
            }
            catch (Exception ex)
            {
                response = new { id, error = ex.Message };
            }
            view.CoreWebView2.PostWebMessageAsJson(json.Serialize(response));
        }
        private object Scope(string slot)
        {
            dynamic app = word;
            if ((int)app.Documents.Count == 0) throw new InvalidOperationException("Open a Word document first.");
            dynamic selection = app.Selection.Range;
            if (slot == "manual" && contextWord != null)
            {
                selection = contextWord;
                contextWord = null;
            }
            int caret = selection.Start;
            bool collapsed = selection.Start == selection.End;
            bool auto = slot == "auto";
            if (!auto && slot != "review" && slot != "manual" && slot != "current") throw new ArgumentException("Unknown text scope.");
            dynamic range = selection.Duplicate;
            if (auto || collapsed)
            {
                range = selection.Paragraphs[1].Range.Duplicate;
                string paragraph = range.Text ?? "";
                if (paragraph.EndsWith("\a", StringComparison.Ordinal)) range.End -= 1;
                if (((string)range.Text ?? "").EndsWith("\r", StringComparison.Ordinal)) range.End -= 1;
            }
            string key = slot;
            if (auto)
            {
                dynamic previous = autoId == null ? null : ranges[autoId];
                if (previous == null || !SameParagraph(previous, range))
                {
                    autoId = "auto" + (++sequence);
                    autoRanges.Enqueue(autoId);
                    if (autoRanges.Count > 12) ranges.Remove(autoRanges.Dequeue());
                }
                key = autoId;
            }
            ranges[key] = range;
            return new { key, text = (string)range.Text ?? "", caret = caret - (int)range.Start, collapsed };
        }
        private static bool SameParagraph(dynamic previous, dynamic range)
        {
            try { return previous.InStory(range) && previous.Start == range.Start; }
            catch (COMException) { return false; }
        }
        private object Apply(Dictionary<string, object> request)
        {
            object saved;
            if (!ranges.TryGetValue((string)request["key"], out saved)) return 0;
            dynamic range = saved;
            string text = (string)request["text"];
            if ((string)range.Text != text) return 0;
            int origin = range.Start;
            int end = range.End;
            int changed = 0;
            int last = end - origin;
            foreach (Dictionary<string, object> edit in (IEnumerable)request["edits"])
            {
                int offset = Convert.ToInt32(edit["start"]);
                string original = (string)edit["original"];
                if (offset < 0 || offset > last || original.Length > last - offset) continue;
                dynamic target = range.Duplicate;
                target.SetRange(origin + offset, origin + offset + original.Length);
                if ((string)target.Text != original) continue;
                if (edit["pointed"] == null) { target.Select(); ((dynamic)word).Activate(); }
                else target.Text = (string)edit["pointed"];
                last = offset;
                changed++;
            }
            return changed;
        }
        protected override void Dispose(bool disposing)
        {
            if (disposing) { ranges.Clear(); view.Dispose(); }
            base.Dispose(disposing);
        }
    }
}
