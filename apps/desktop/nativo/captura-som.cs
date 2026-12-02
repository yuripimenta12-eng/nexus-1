// Captura o som de UM programa (e dos processos filhos dele) no Windows 10 2004+ / 11,
// pela API de "process loopback" do próprio Windows. As vozes da call do Nexus não entram.
// Uso: captura-som.exe [nome do processo, padrão Spotify]
// Saída: PCM 16 bits, 48 kHz, estéreo, intercalado, no stdout. Sai quando o stdin fecha
// (o app do Nexus fechou) ou quando o programa alvo fecha.
// Compilar: %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /optimize /out:bin\captura-som.exe nativo\captura-som.cs
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

static class CapturaSom
{
    const int TAXA = 48000, CANAIS = 2, BITS = 16;

    [StructLayout(LayoutKind.Sequential)]
    struct WaveFormatEx
    {
        public ushort wFormatTag, nChannels; public uint nSamplesPerSec, nAvgBytesPerSec;
        public ushort nBlockAlign, wBitsPerSample, cbSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ParametrosAtivacao { public int tipo; public uint pid; public int modo; } // AUDIOCLIENT_ACTIVATION_PARAMS

    [StructLayout(LayoutKind.Explicit)]
    struct PropVariantBlob { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public uint cbSize; [FieldOffset(16)] public IntPtr pBlobData; }

    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivateAudioInterfaceAsyncOperation
    {
        void GetActivateResult(out int hr, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivateAudioInterfaceCompletionHandler
    {
        void ActivateCompleted(IActivateAudioInterfaceAsyncOperation op);
    }

    [ComImport, Guid("94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAgileObject { }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, uint flags, long bufferDuration, long periodicity, ref WaveFormatEx format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long def, out long min);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService([MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devPos, out ulong qpcPos);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }

    [DllImport("Mmdevapi.dll", ExactSpelling = true, PreserveSig = false)]
    static extern void ActivateAudioInterfaceAsync([MarshalAs(UnmanagedType.LPWStr)] string path,
        [MarshalAs(UnmanagedType.LPStruct)] Guid riid, IntPtr parametros,
        IActivateAudioInterfaceCompletionHandler handler, out IActivateAudioInterfaceAsyncOperation op);

    // O Windows chama de outra thread quando a ativação termina (precisa ser "agile")
    class Concluido : IActivateAudioInterfaceCompletionHandler, IAgileObject
    {
        public readonly ManualResetEvent Pronto = new ManualResetEvent(false);
        public int Hr; public object Cliente;
        public void ActivateCompleted(IActivateAudioInterfaceAsyncOperation op)
        {
            try { op.GetActivateResult(out Hr, out Cliente); } catch (Exception e) { Hr = Marshal.GetHRForException(e); }
            Pronto.Set();
        }
    }

    static Process AcharAlvo(string nome)
    {
        var lista = Process.GetProcessesByName(nome);
        // O processo com a janela principal é a raiz (os filhos tocam o som e entram junto)
        return lista.FirstOrDefault(p => p.MainWindowHandle != IntPtr.Zero)
            ?? lista.OrderBy(p => { try { return p.StartTime; } catch { return DateTime.MaxValue; } }).FirstOrDefault();
    }

    [MTAThread]
    static int Main(string[] args)
    {
        string nome = args.Length > 0 ? args[0] : "Spotify";
        var alvo = AcharAlvo(nome);
        if (alvo == null) { Console.Error.WriteLine("NAO_ACHEI " + nome); return 2; }

        var param = new ParametrosAtivacao { tipo = 1 /* PROCESS_LOOPBACK */, pid = (uint)alvo.Id, modo = 0 /* incluir a árvore */ };
        IntPtr pParam = Marshal.AllocHGlobal(Marshal.SizeOf(param));
        IntPtr pVar = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(PropVariantBlob)));
        Marshal.StructureToPtr(param, pParam, false);
        Marshal.StructureToPtr(new PropVariantBlob { vt = 65 /* VT_BLOB */, cbSize = (uint)Marshal.SizeOf(param), pBlobData = pParam }, pVar, false);

        var fim = new Concluido();
        IActivateAudioInterfaceAsyncOperation op;
        try
        {
            ActivateAudioInterfaceAsync("VAD\\Process_Loopback", typeof(IAudioClient).GUID, pVar, fim, out op);
        }
        catch (Exception e) { Console.Error.WriteLine("SEM_SUPORTE " + e.Message); return 3; }
        if (!fim.Pronto.WaitOne(5000) || fim.Hr != 0 || fim.Cliente == null)
        {
            Console.Error.WriteLine("SEM_SUPORTE 0x" + fim.Hr.ToString("X8"));
            return 3;
        }
        var cliente = (IAudioClient)fim.Cliente;

        var fmt = new WaveFormatEx
        {
            wFormatTag = 1, nChannels = CANAIS, nSamplesPerSec = TAXA, wBitsPerSample = BITS,
            nBlockAlign = CANAIS * BITS / 8, nAvgBytesPerSec = TAXA * CANAIS * BITS / 8, cbSize = 0,
        };
        // LOOPBACK | EVENTCALLBACK | AUTOCONVERTPCM; buffer de 20 ms
        int hr = cliente.Initialize(0, 0x00020000 | 0x00040000 | 0x80000000, 200000, 0, ref fmt, IntPtr.Zero);
        if (hr != 0) { Console.Error.WriteLine("INIT 0x" + hr.ToString("X8")); return 4; }
        var evento = new AutoResetEvent(false);
        cliente.SetEventHandle(evento.SafeWaitHandle.DangerousGetHandle());
        object svc;
        hr = cliente.GetService(typeof(IAudioCaptureClient).GUID, out svc);
        if (hr != 0) { Console.Error.WriteLine("SERVICO 0x" + hr.ToString("X8")); return 4; }
        var captura = (IAudioCaptureClient)svc;

        var saida = Console.OpenStandardOutput();
        bool rodando = true;
        // stdin fechado = o app do Nexus parou ou fechou
        new Thread(() => { try { Console.OpenStandardInput().CopyTo(Stream.Null); } catch { } rodando = false; evento.Set(); }) { IsBackground = true }.Start();

        cliente.Start();
        Console.Error.WriteLine("OK " + alvo.Id);
        var buf = new byte[TAXA * fmt.nBlockAlign]; // até 1 s por pacote
        try
        {
            while (rodando)
            {
                evento.WaitOne(200);
                if (alvo.HasExited) break;
                uint frames;
                while (rodando && captura.GetNextPacketSize(out frames) == 0 && frames > 0)
                {
                    IntPtr dados; uint flags; ulong a, b;
                    if (captura.GetBuffer(out dados, out frames, out flags, out a, out b) != 0) break;
                    int bytes = (int)frames * fmt.nBlockAlign;
                    if (bytes > buf.Length) buf = new byte[bytes];
                    if ((flags & 0x2) != 0) Array.Clear(buf, 0, bytes); // SILENT
                    else Marshal.Copy(dados, buf, 0, bytes);
                    captura.ReleaseBuffer(frames);
                    saida.Write(buf, 0, bytes);
                }
                saida.Flush();
            }
        }
        catch (IOException) { /* stdout fechado */ }
        cliente.Stop();
        return 0;
    }
}
