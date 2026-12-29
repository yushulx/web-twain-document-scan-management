using Microsoft.AspNetCore.Mvc;

namespace DwtMigrationSample.Controllers;

[ApiController]
[Route("api/scans")]
public class UploadController : ControllerBase
{
    private const long MaxUploadBytes = 50 * 1024 * 1024;

    [HttpPost("upload")]
    [RequestSizeLimit(MaxUploadBytes)]
    public async Task<IActionResult> UploadAsync([FromForm] IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new { error = "Empty upload." });
        }

        var safeName = Path.GetFileName(file.FileName);
        var targetDir = Path.Combine(Path.GetTempPath(), "dwt-migrated-scans");
        Directory.CreateDirectory(targetDir);
        var storedName = $"{Guid.NewGuid():N}-{safeName}";
        var fullPath = Path.Combine(targetDir, storedName);

        await using var stream = System.IO.File.Create(fullPath);
        await file.CopyToAsync(stream, ct);

        return Ok(new { storedName, bytes = file.Length, contentType = file.ContentType });
    }
}
