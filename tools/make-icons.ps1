# Generates icons/icon{16,32,48,128}.png: a bold "R" with a red "no" sign over it.
# Run:  powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot "..\icons"
New-Item -ItemType Directory -Force $outDir | Out-Null

$orangeColor = [System.Drawing.Color]::FromArgb(255, 69, 0)
$redColor    = [System.Drawing.Color]::FromArgb(214, 18, 28)

foreach ($size in 16, 32, 48, 128) {
    # Draw at 8x and scale down: much smoother edges at small sizes.
    $S = [single]($size * 8)
    $big = New-Object System.Drawing.Bitmap ([int]$S), ([int]$S)
    $g = [System.Drawing.Graphics]::FromImage($big)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $ring = $S * 0.13
    $pad  = $ring / 2 + $S * 0.01
    $d    = $S - 2 * $pad
    $c    = $S / 2

    # White disc
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)), $pad, $pad, $d, $d)

    # "R" as a path, measured and centred exactly in the disc
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $family = New-Object System.Drawing.FontFamily("Arial Black")
    $path.AddString("R", $family, [int][System.Drawing.FontStyle]::Bold, 100, (New-Object System.Drawing.PointF(0, 0)), [System.Drawing.StringFormat]::GenericTypographic)
    $b = $path.GetBounds()
    $targetH = $S * 0.54
    $scale = $targetH / $b.Height
    $m = New-Object System.Drawing.Drawing2D.Matrix
    $m.Translate($c, $c)
    $m.Scale($scale, $scale)
    $m.Translate(-($b.X + $b.Width / 2), -($b.Y + $b.Height / 2))
    $path.Transform($m)
    $g.FillPath((New-Object System.Drawing.SolidBrush $orangeColor), $path)

    # Slash: a bit thinner than the ring so the R stays readable underneath
    $o = ($d / 2) * 0.7071
    $slash = New-Object System.Drawing.Pen $redColor, ($ring * 0.75)
    $g.DrawLine($slash, ($c - $o), ($c - $o), ($c + $o), ($c + $o))
    $red = New-Object System.Drawing.Pen $redColor, $ring

    # Ring on top
    $g.DrawEllipse($red, $pad, $pad, $d, $d)
    $g.Dispose()

    # Downscale to the real size
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g2 = [System.Drawing.Graphics]::FromImage($bmp)
    $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g2.DrawImage($big, 0, 0, $size, $size)
    $g2.Dispose(); $big.Dispose()

    $file = Join-Path $outDir "icon$size.png"
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output "Wrote $file"
}
